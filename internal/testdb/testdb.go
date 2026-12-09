// Package testdb gives tests their own MariaDB database on the dev server (through the SSH tunnel).
//
// Each call creates dondeturno_test_<random>, migrates it and drops it afterwards, so sessions can run
// tests in parallel. The DSN (no database) comes from DT_TEST_DSN, or from .env.dev at the repo root.
// Tunnel:  ssh -f -N -L 3307:127.0.0.1:3306 vultr
package testdb

import (
	"bufio"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-sql-driver/mysql"

	"dondeturno/internal/database"
)

// DSN returns the server DSN for tests.
func DSN() (string, error) {
	if v := os.Getenv("DT_TEST_DSN"); v != "" {
		return v, nil
	}
	dir, _ := os.Getwd()
	for {
		if v, ok := readEnvFile(filepath.Join(dir, ".env.dev"), "DT_TEST_DSN"); ok {
			return v, nil
		}
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			break
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	return "", fmt.Errorf("DT_TEST_DSN not set and not found in .env.dev")
}

func readEnvFile(path, key string) (string, bool) {
	f, err := os.Open(path)
	if err != nil {
		return "", false
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if v, ok := strings.CutPrefix(line, key+"="); ok {
			return strings.Trim(v, `'"`), true
		}
	}
	return "", false
}

// Open creates and migrates a fresh database; call the returned func to drop it.
// For TestMain; tests use New.
func Open(ctx context.Context) (*sql.DB, func(), error) {
	dsn, err := DSN()
	if err != nil {
		return nil, nil, err
	}
	cfg, err := mysql.ParseDSN(dsn)
	if err != nil {
		return nil, nil, err
	}
	cfg.DBName = ""
	database.Normalize(cfg)
	admin, err := sql.Open("mysql", cfg.FormatDSN())
	if err != nil {
		return nil, nil, err
	}
	pctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := admin.PingContext(pctx); err != nil {
		admin.Close()
		return nil, nil, fmt.Errorf("test database not reachable (is the tunnel up? ssh -f -N -L 3307:127.0.0.1:3306 vultr): %w", err)
	}
	var b [6]byte
	_, _ = rand.Read(b[:])
	name := "dondeturno_test_" + hex.EncodeToString(b[:])
	if _, err := admin.ExecContext(ctx, "CREATE DATABASE `"+name+"` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_520_ci"); err != nil {
		admin.Close()
		return nil, nil, err
	}
	drop := func() {
		dctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		_, _ = admin.ExecContext(dctx, "DROP DATABASE IF EXISTS `"+name+"`")
		admin.Close()
	}
	cfg.DBName = name
	db, err := database.Open(cfg.FormatDSN())
	if err != nil {
		drop()
		return nil, nil, err
	}
	if err := database.Migrate(ctx, db, slog.New(slog.NewTextHandler(io.Discard, nil))); err != nil {
		db.Close()
		drop()
		return nil, nil, err
	}
	return db, func() { db.Close(); drop() }, nil
}

// New returns a fresh migrated database dropped when the test ends.
func New(t testing.TB) *sql.DB {
	t.Helper()
	db, cleanup, err := Open(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(cleanup)
	return db
}
