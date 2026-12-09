// Package media stores public files (profile photos) in Cloudflare R2, or on the local disk when R2 is not
// configured (development; served by the app under /media/). Keys are random, so files are cached forever.
package media

import (
	"context"
	"crypto/rand"
	"encoding/base32"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"dondeturno/internal/config"
)

// Store keeps public files by key.
type Store interface {
	Put(ctx context.Context, key string, data []byte, contentType string) error
	Delete(ctx context.Context, key string) error
}

// R2Configured reports whether the R2 credentials (account, key id, secret) are set.
func R2Configured(cfg config.Config) bool {
	return cfg.R2AccountID != "" && cfg.R2AccessKeyID != "" && cfg.R2SecretAccessKey != ""
}

// NewR2 returns an R2 client for a bucket.
func NewR2(cfg config.Config, bucket string) *R2 {
	return &R2{
		Endpoint:  "https://" + cfg.R2AccountID + ".r2.cloudflarestorage.com",
		Bucket:    bucket,
		AccessKey: cfg.R2AccessKeyID,
		SecretKey: cfg.R2SecretAccessKey,
	}
}

// FromConfig returns the R2 media bucket when configured, else a local store in localDir.
func FromConfig(cfg config.Config, localDir string, log *slog.Logger) Store {
	if R2Configured(cfg) && cfg.R2MediaBucket != "" {
		return NewR2(cfg, cfg.R2MediaBucket)
	}
	if log != nil {
		log.Warn("R2 not configured: photos are stored on the local disk and served under /media/", "dir", localDir, "media_url", cfg.MediaURL)
	}
	return &Local{Dir: localDir}
}

var keyEnc = base32.NewEncoding("abcdefghijklmnopqrstuvwxyz234567").WithPadding(base32.NoPadding)

// NewKey returns a random key like "p/3x9…q.jpg" (120 random bits).
func NewKey(prefix, ext string) string {
	b := make([]byte, 15)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return prefix + "/" + keyEnc.EncodeToString(b) + ext
}

var keyRe = regexp.MustCompile(`^[a-z0-9]+(/[a-z0-9]+)*\.(jpg|png|webp)$`)

// ValidKey reports whether a key has the shape NewKey produces (no dots or traversal).
func ValidKey(key string) bool { return len(key) <= 200 && keyRe.MatchString(key) }

// Local stores files under Dir and serves them (mount at /media/).
type Local struct{ Dir string }

func (l *Local) path(key string) (string, error) {
	if !ValidKey(key) {
		return "", errors.New("media: invalid key")
	}
	return filepath.Join(l.Dir, filepath.FromSlash(key)), nil
}

// Put implements Store (write to a temp file, then rename).
func (l *Local) Put(_ context.Context, key string, data []byte, _ string) error {
	p, err := l.path(key)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(p), ".tmp-*")
	if err != nil {
		return err
	}
	_, werr := f.Write(data)
	cerr := f.Close()
	if err := errors.Join(werr, cerr); err != nil {
		os.Remove(f.Name())
		return err
	}
	if err := os.Chmod(f.Name(), 0o644); err != nil {
		os.Remove(f.Name())
		return err
	}
	return os.Rename(f.Name(), p)
}

// Delete implements Store; a missing file is not an error.
func (l *Local) Delete(_ context.Context, key string) error {
	p, err := l.path(key)
	if err != nil {
		return err
	}
	if err := os.Remove(p); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

// Exists reports whether a key is stored (tests, diagnostics).
func (l *Local) Exists(key string) bool {
	p, err := l.path(key)
	if err != nil {
		return false
	}
	_, err = os.Stat(p)
	return err == nil
}

// Read returns a stored file.
func (l *Local) Read(key string) ([]byte, error) {
	p, err := l.path(key)
	if err != nil {
		return nil, err
	}
	return os.ReadFile(p)
}

// ServeHTTP serves GET /media/{key} with long cache headers, like media.dondeturno.app.
func (l *Local) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	key := strings.TrimPrefix(r.URL.Path, "/media/")
	p, err := l.path(key)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	f, err := os.Open(p)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || st.IsDir() {
		http.NotFound(w, r)
		return
	}
	ct := "image/jpeg"
	switch filepath.Ext(p) {
	case ".png":
		ct = "image/png"
	case ".webp":
		ct = "image/webp"
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	http.ServeContent(w, r, "", st.ModTime(), f)
}

// readAllLimit reads at most n bytes; more → errTooLarge.
func readAllLimit(r io.Reader, n int64) ([]byte, error) {
	b, err := io.ReadAll(io.LimitReader(r, n+1))
	if err != nil {
		return nil, err
	}
	if int64(len(b)) > n {
		return nil, ErrTooLarge
	}
	return b, nil
}

// httpClient is shared by the R2 client.
var httpClient = &http.Client{Timeout: 5 * time.Minute}
