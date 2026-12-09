// Package database opens MariaDB, runs migrations and provides named locks and transactions.
package database

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"time"

	"github.com/go-sql-driver/mysql"
	"github.com/pressly/goose/v3"

	"dondeturno/db"
	"dondeturno/internal/store"
)

// Open connects with the settings every connection must have, whatever the DSN says:
// UTC (session time_zone '+00:00', parseTime, loc=UTC), utf8mb4_unicode_520_ci.
func Open(dsn string) (*sql.DB, error) {
	cfg, err := mysql.ParseDSN(dsn)
	if err != nil {
		return nil, fmt.Errorf("parse DT_DB_DSN: %w", err)
	}
	Normalize(cfg)
	conn, err := mysql.NewConnector(cfg)
	if err != nil {
		return nil, err
	}
	d := sql.OpenDB(conn)
	d.SetMaxOpenConns(20)
	d.SetMaxIdleConns(5)
	d.SetConnMaxLifetime(30 * time.Minute)
	d.SetConnMaxIdleTime(5 * time.Minute)
	return d, nil
}

// Normalize forces UTC and the collation on a parsed DSN.
func Normalize(cfg *mysql.Config) {
	cfg.ParseTime = true
	cfg.Loc = time.UTC
	cfg.Collation = "utf8mb4_unicode_520_ci"
	if cfg.Params == nil {
		cfg.Params = map[string]string{}
	}
	cfg.Params["time_zone"] = "'+00:00'"
	cfg.MultiStatements = false
}

// LockName namespaces a GET_LOCK name by database, because lock names are global to the MariaDB server
// (production, dev and every test database share it).
func LockName(ctx context.Context, d *sql.DB, name string) (string, error) {
	var dbName sql.NullString
	if err := d.QueryRowContext(ctx, "SELECT DATABASE()").Scan(&dbName); err != nil {
		return "", err
	}
	n := dbName.String + ":" + name
	if len(n) > 64 {
		n = n[len(n)-64:]
	}
	return n, nil
}

// ErrLockBusy is returned by TryLock when another connection holds the lock.
var ErrLockBusy = errors.New("lock held by another process")

// Lock is a held GET_LOCK on a dedicated connection.
type Lock struct {
	conn *sql.Conn
	name string
}

// AcquireLock waits up to timeout for the named lock (namespaced by database).
func AcquireLock(ctx context.Context, d *sql.DB, name string, timeout time.Duration) (*Lock, error) {
	full, err := LockName(ctx, d, name)
	if err != nil {
		return nil, err
	}
	conn, err := d.Conn(ctx)
	if err != nil {
		return nil, err
	}
	var got sql.NullInt64
	if err := conn.QueryRowContext(ctx, "SELECT GET_LOCK(?, ?)", full, int(timeout.Seconds())).Scan(&got); err != nil {
		conn.Close()
		return nil, err
	}
	if !got.Valid || got.Int64 != 1 {
		conn.Close()
		return nil, ErrLockBusy
	}
	return &Lock{conn: conn, name: full}, nil
}

// Alive checks that the connection holding the lock still holds it.
func (l *Lock) Alive(ctx context.Context) bool {
	var mine sql.NullInt64
	err := l.conn.QueryRowContext(ctx, "SELECT IS_USED_LOCK(?) = CONNECTION_ID()", l.name).Scan(&mine)
	return err == nil && mine.Valid && mine.Int64 == 1
}

// Release frees the lock and its connection.
func (l *Lock) Release() {
	if l == nil || l.conn == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, _ = l.conn.ExecContext(ctx, "SELECT RELEASE_LOCK(?)", l.name)
	_ = l.conn.Close()
	l.conn = nil
}

// Migrate applies all pending migrations under GET_LOCK('<db>:migrate').
func Migrate(ctx context.Context, d *sql.DB, log *slog.Logger) error {
	lock, err := AcquireLock(ctx, d, "migrate", 120*time.Second)
	if err != nil {
		return fmt.Errorf("migration lock: %w", err)
	}
	defer lock.Release()
	sub, err := fs.Sub(db.Migrations, "migrations")
	if err != nil {
		return err
	}
	p, err := goose.NewProvider(goose.DialectMySQL, d, sub)
	if err != nil {
		return err
	}
	res, err := p.Up(ctx)
	for _, r := range res {
		if r.Error == nil {
			log.Info("migration applied", "version", r.Source.Version, "file", r.Source.Path, "ms", r.Duration.Milliseconds())
		}
	}
	if err != nil {
		return fmt.Errorf("migrate: %w", err)
	}
	return nil
}

// MigrationsDone reports whether the database is at the latest embedded version.
func MigrationsDone(ctx context.Context, d *sql.DB) (bool, error) {
	sub, err := fs.Sub(db.Migrations, "migrations")
	if err != nil {
		return false, err
	}
	p, err := goose.NewProvider(goose.DialectMySQL, d, sub)
	if err != nil {
		return false, err
	}
	has, err := p.HasPending(ctx)
	return !has, err
}

// InTx runs fn in a transaction with sqlc queries bound to it; commits when fn returns nil.
func InTx(ctx context.Context, d *sql.DB, fn func(tx *sql.Tx, q *store.Queries) error) (err error) {
	tx, err := d.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() {
		if p := recover(); p != nil {
			_ = tx.Rollback()
			panic(p)
		}
		if err != nil {
			_ = tx.Rollback()
		}
	}()
	if err = fn(tx, store.New(tx)); err != nil {
		return err
	}
	return tx.Commit()
}

// IsDuplicate reports a MariaDB duplicate-key error (1062).
func IsDuplicate(err error) bool {
	var me *mysql.MySQLError
	return errors.As(err, &me) && me.Number == 1062
}

// Now is the current time truncated to DATETIME(3) precision, in UTC.
func Now() time.Time { return time.Now().UTC().Truncate(time.Millisecond) }
