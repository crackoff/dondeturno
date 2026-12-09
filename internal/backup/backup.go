// Package backup dumps the database (mariadb-dump --single-transaction | gzip) to the local backup dir,
// keeps the last 7 and uploads to the R2 backup bucket (§13.2). Run by `dondeturno backup` (systemd timer).
package backup

import (
	"compress/gzip"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"

	"dondeturno/internal/alert"
	"dondeturno/internal/config"
	"dondeturno/internal/media"
)

// Keep is how many local backups are kept.
const Keep = 7

const prefix, suffix = "dondeturno-", ".sql.gz"

// Backup makes one backup file. Dump and Upload are pluggable (tests fake them).
type Backup struct {
	Dir  string
	Keep int
	// Dump writes the SQL dump to w.
	Dump func(ctx context.Context, w io.Writer) error
	// Upload sends the finished file; nil skips the upload.
	Upload func(ctx context.Context, name, path string) error
	Now    func() time.Time
	Log    *slog.Logger
}

// Run writes <Dir>/dondeturno-<UTC time>.sql.gz, removes old files beyond Keep and uploads the new one.
// Returns the file path.
func (b *Backup) Run(ctx context.Context) (string, error) {
	now := time.Now()
	if b.Now != nil {
		now = b.Now()
	}
	if err := os.MkdirAll(b.Dir, 0o700); err != nil {
		return "", err
	}
	name := prefix + now.UTC().Format("20060102T150405Z") + suffix
	final := filepath.Join(b.Dir, name)
	tmp, err := os.CreateTemp(b.Dir, ".partial-*")
	if err != nil {
		return "", err
	}
	defer os.Remove(tmp.Name()) // no-op after the rename
	gz := gzip.NewWriter(tmp)
	err = b.Dump(ctx, gz)
	err = errors.Join(err, gz.Close())
	err = errors.Join(err, tmp.Sync(), tmp.Close())
	if err != nil {
		return "", fmt.Errorf("dump: %w", err)
	}
	if err := os.Chmod(tmp.Name(), 0o600); err != nil {
		return "", err
	}
	if err := os.Rename(tmp.Name(), final); err != nil {
		return "", err
	}
	keep := b.Keep
	if keep <= 0 {
		keep = Keep
	}
	if err := Rotate(b.Dir, keep); err != nil {
		return final, fmt.Errorf("rotate: %w", err)
	}
	if b.Upload == nil {
		if b.Log != nil {
			b.Log.Warn("backup upload skipped: R2 backup bucket not configured", "file", final)
		}
		return final, nil
	}
	if err := b.Upload(ctx, name, final); err != nil {
		return final, fmt.Errorf("upload: %w", err)
	}
	return final, nil
}

// Rotate deletes all but the newest keep backup files in dir (names sort by time).
func Rotate(dir string, keep int) error {
	ents, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	var names []string
	for _, e := range ents {
		if n := e.Name(); !e.IsDir() && strings.HasPrefix(n, prefix) && strings.HasSuffix(n, suffix) {
			names = append(names, n)
		}
	}
	sort.Strings(names)
	var errs []error
	for len(names) > keep {
		errs = append(errs, os.Remove(filepath.Join(dir, names[0])))
		names = names[1:]
	}
	return errors.Join(errs...)
}

// Run makes one backup from the configuration; failures are alerted (Telegram when configured).
func Run(ctx context.Context, cfg config.Config, log *slog.Logger) error {
	notifier := alert.FromConfig(cfg, log)
	defer func() {
		cctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		notifier.Close(cctx)
	}()
	b := &Backup{Dir: cfg.BackupDir, Keep: Keep, Log: log, Dump: func(ctx context.Context, w io.Writer) error {
		return MariaDBDump(ctx, cfg.DBDSN, w)
	}}
	if media.R2Configured(cfg) && cfg.R2BackupBucket != "" {
		r2 := media.NewR2(cfg, cfg.R2BackupBucket)
		b.Upload = func(ctx context.Context, name, path string) error {
			return r2.PutFile(ctx, "db/"+name, path, "application/gzip")
		}
	}
	start := time.Now()
	path, err := b.Run(ctx)
	if err != nil {
		log.Error("backup failed", "err", err)
		notifier.Alert(ctx, "backup failed: "+err.Error())
		return err
	}
	st, _ := os.Stat(path)
	var size int64
	if st != nil {
		size = st.Size()
	}
	log.Info("backup done", "file", path, "bytes", size, "uploaded", b.Upload != nil, "ms", time.Since(start).Milliseconds())
	return nil
}

// MariaDBDump runs mariadb-dump (or mysqldump) for the DSN's database. Credentials go through a temporary
// option file (mode 600), never argv, so they do not show in the process list.
func MariaDBDump(ctx context.Context, dsn string, w io.Writer) error {
	c, err := mysql.ParseDSN(dsn)
	if err != nil {
		return fmt.Errorf("parse DT_DB_DSN: %w", err)
	}
	if c.DBName == "" {
		return errors.New("DT_DB_DSN has no database name")
	}
	bin, err := exec.LookPath("mariadb-dump")
	if err != nil {
		if bin, err = exec.LookPath("mysqldump"); err != nil {
			return errors.New("mariadb-dump not found in PATH")
		}
	}
	opt, err := os.CreateTemp("", "dondeturno-dump-*.cnf")
	if err != nil {
		return err
	}
	defer os.Remove(opt.Name())
	if err := opt.Chmod(0o600); err != nil {
		opt.Close()
		return err
	}
	if _, err := io.WriteString(opt, OptionFile(c)); err != nil {
		opt.Close()
		return err
	}
	if err := opt.Close(); err != nil {
		return err
	}
	// --defaults-extra-file must be the first option.
	cmd := exec.CommandContext(ctx, bin, "--defaults-extra-file="+opt.Name(),
		"--single-transaction", "--quick", "--hex-blob", "--default-character-set=utf8mb4",
		"--no-tablespaces", "--skip-lock-tables", "--databases", c.DBName)
	cmd.Stdout = w
	var stderr strings.Builder
	cmd.Stderr = &limitedWriter{w: &stderr, n: 4000}
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("%s: %w: %s", filepath.Base(bin), err, strings.TrimSpace(stderr.String()))
	}
	return nil
}

// OptionFile renders the [client] section for a parsed DSN.
func OptionFile(c *mysql.Config) string {
	var b strings.Builder
	b.WriteString("[client]\n")
	b.WriteString("user=" + quoteOpt(c.User) + "\n")
	if c.Passwd != "" {
		b.WriteString("password=" + quoteOpt(c.Passwd) + "\n")
	}
	switch c.Net {
	case "unix":
		b.WriteString("socket=" + quoteOpt(c.Addr) + "\n")
	default:
		host, port, err := net.SplitHostPort(c.Addr)
		if err != nil {
			host, port = c.Addr, ""
		}
		if host == "" || host == "localhost" {
			host = "127.0.0.1" // TCP, as the DSN says (localhost would mean the socket)
		}
		b.WriteString("host=" + quoteOpt(host) + "\n")
		if port != "" {
			b.WriteString("port=" + port + "\n")
		}
		b.WriteString("protocol=TCP\n")
	}
	return b.String()
}

// quoteOpt quotes an option-file value (backslash escapes inside double quotes).
func quoteOpt(s string) string {
	return `"` + strings.NewReplacer(`\`, `\\`, `"`, `\"`, "\n", `\n`).Replace(s) + `"`
}

type limitedWriter struct {
	w io.Writer
	n int
}

func (l *limitedWriter) Write(p []byte) (int, error) {
	if l.n > 0 {
		q := p
		if len(q) > l.n {
			q = q[:l.n]
		}
		k, _ := l.w.Write(q)
		l.n -= k
	}
	return len(p), nil
}
