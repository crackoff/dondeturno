// Command dondeturno is the whole DondeTurno backend: API, SPA, background jobs.
//
//	dondeturno [serve]                     run the servers and jobs (default)
//	dondeturno migrate                     apply database migrations and exit
//	dondeturno backup                      dump the database (systemd timer)
//	dondeturno grant-owner <country> <phone>  mark a platform owner (creates the user if needed)
//	dondeturno seed                        demo data for development (refuses DT_ENV=production)
//
// Configuration comes only from DT_* environment variables (see internal/config).
package main

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"dondeturno/internal/alert"
	"dondeturno/internal/api"
	"dondeturno/internal/auth"
	"dondeturno/internal/backup"
	"dondeturno/internal/billing"
	"dondeturno/internal/config"
	"dondeturno/internal/database"
	"dondeturno/internal/devseed"
	"dondeturno/internal/email"
	"dondeturno/internal/httpserver"
	"dondeturno/internal/jobs"
	"dondeturno/internal/media"
	"dondeturno/internal/sms"
	"dondeturno/internal/store"
)

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "dondeturno:", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	cmd := "serve"
	if len(args) > 0 {
		cmd, args = args[0], args[1:]
	}
	if cmd == "help" || cmd == "-h" || cmd == "--help" {
		fmt.Println("usage: dondeturno [serve|migrate|backup|grant-owner <country> <phone>|seed]")
		return nil
	}
	cfg, err := config.FromEnv()
	if err != nil {
		return err
	}
	// Without R2 in development, photos live in the local store served by this process under /media/.
	if !cfg.Production() && os.Getenv("DT_MEDIA_URL") == "" && !(media.R2Configured(cfg) && cfg.R2MediaBucket != "") {
		cfg.MediaURL = "http://localhost" + listenPort(cfg.Listen) + "/media"
	}
	log := newLogger(cfg.LogLevel)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if cmd == "backup" {
		return backup.Run(ctx, cfg, log)
	}

	db, err := database.Open(cfg.DBDSN)
	if err != nil {
		return err
	}
	defer db.Close()
	if err := waitDB(ctx, db, log); err != nil {
		return err
	}

	switch cmd {
	case "serve":
		return serve(ctx, cfg, db, log)
	case "migrate":
		return database.Migrate(ctx, db, log)
	case "grant-owner":
		if len(args) != 2 {
			return errors.New("usage: dondeturno grant-owner <country> <phone>, e.g. grant-owner UY '099 000 001'")
		}
		if err := database.Migrate(ctx, db, log); err != nil {
			return err
		}
		return grantOwner(ctx, db, args[0], args[1], log)
	case "seed":
		if cfg.Production() {
			return errors.New("seed refuses to run with DT_ENV=production")
		}
		if err := database.Migrate(ctx, db, log); err != nil {
			return err
		}
		if err := devseed.Run(ctx, db, cfg.Env, log); err != nil {
			return err
		}
		log.Info("seed done", "gym", devseed.GymSlug, "admin", devseed.AdminPhone, "teacher", devseed.TeacherPhone,
			"student", devseed.StudentPhone, "owner", devseed.OwnerPhone)
		return nil
	default:
		return fmt.Errorf("unknown command %q", cmd)
	}
}

func newLogger(level string) *slog.Logger {
	var l slog.Level
	if err := l.UnmarshalText([]byte(level)); err != nil {
		l = slog.LevelInfo
	}
	return slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: l}))
}

// waitDB retries the first connection for up to 30 s (MariaDB may start after us on boot).
func waitDB(ctx context.Context, db *sql.DB, log *slog.Logger) error {
	deadline := time.Now().Add(30 * time.Second)
	for {
		pctx, cancel := context.WithTimeout(ctx, 5*time.Second)
		err := db.PingContext(pctx)
		cancel()
		if err == nil {
			return nil
		}
		if time.Now().After(deadline) || ctx.Err() != nil {
			return fmt.Errorf("database not reachable: %w", err)
		}
		log.Warn("waiting for database", "err", err)
		time.Sleep(2 * time.Second)
	}
}

func grantOwner(ctx context.Context, db *sql.DB, country, typed string, log *slog.Logger) error {
	// Accept the calling code too ("+598"), as scripts/grant-owner.sh allows it.
	country = strings.ToUpper(strings.TrimSpace(country))
	if c, ok := map[string]string{"+598": "UY", "598": "UY", "+54": "AR", "54": "AR", "+55": "BR", "55": "BR"}[country]; ok {
		country = c
	}
	e164, err := auth.ParsePhone(country, typed)
	if err != nil {
		return err
	}
	return database.InTx(ctx, db, func(_ *sql.Tx, q *store.Queries) error {
		id, err := q.UpsertUserByPhone(ctx, e164)
		if err != nil {
			return err
		}
		if err := q.SetUserPlatformOwner(ctx, store.SetUserPlatformOwnerParams{IsPlatformOwner: true, ID: uint64(id)}); err != nil {
			return err
		}
		log.Info("platform owner granted", "user_id", id, "phone", e164)
		return nil
	})
}

func newSender(cfg config.Config, log *slog.Logger) sms.Sender {
	if cfg.SMSProvider == "twilio" {
		return &sms.Twilio{AccountSID: cfg.TwilioAccountSID, AuthToken: cfg.TwilioAuthToken, From: cfg.TwilioFrom, APIBase: cfg.TwilioAPIBase}
	}
	return &sms.Console{Logger: log}
}

// newEmailSender is Resend when DT_RESEND_API_KEY is set, else the console in development (the link is logged)
// and nothing in production (email sign-in is off; links never go to the log there).
func newEmailSender(cfg config.Config, log *slog.Logger) email.Sender {
	switch {
	case cfg.ResendAPIKey != "":
		return &email.Resend{APIKey: cfg.ResendAPIKey, From: cfg.EmailFrom, APIBase: cfg.ResendAPIBase}
	case cfg.Production():
		return email.Off{}
	default:
		return &email.Console{Logger: log}
	}
}

// newAuth builds the auth service with the configured school sign-in providers and captcha.
func newAuth(cfg config.Config, db *sql.DB) *auth.Service {
	svc := &auth.Service{DB: db, Config: cfg, Limiter: auth.NewLimiter(), OAuth: map[string]auth.OAuthProvider{}}
	if cfg.GoogleEnabled() {
		g := &auth.Google{ClientID: cfg.GoogleClientID, ClientSecret: cfg.GoogleClientSecret}
		svc.OAuth[g.Name()] = g
	}
	if cfg.TurnstileEnabled() {
		svc.Captcha = &auth.Turnstile{Secret: cfg.TurnstileSecret, VerifyURL: cfg.TurnstileVerifyURL}
	}
	return svc
}

func serve(ctx context.Context, cfg config.Config, db *sql.DB, log *slog.Logger) error {
	var migrated atomic.Bool
	if err := database.Migrate(ctx, db, log); err != nil {
		return err
	}
	migrated.Store(true)
	for _, m := range cfg.MissingKeys() {
		log.Warn("optional setting missing: feature off", "key", m.Key, "off", m.Off)
	}

	notifier := alert.Log{Logger: log}
	sender := newSender(cfg, log)
	authSvc := newAuth(cfg, db)
	runner := jobs.NewRunner(jobs.Deps{Config: cfg, DB: db, Logger: log, SMS: sender, Email: newEmailSender(cfg, log), Alert: notifier})
	srv := &api.Server{Config: cfg, DB: db, Auth: authSvc, Jobs: runner, Alert: notifier, Logger: log, Media: media.FromConfig(cfg, mediaDir(cfg), log),
		Billing: billing.New(db, cfg, log)}
	log.Info("paddle", "env", cfg.PaddleEnv, "checkout", cfg.PaddleCheckout(),
		"webhook", cfg.PaddleWebhookSecret != "", "api", cfg.PaddleAPIKey != "")

	handler, err := httpserver.Handler(cfg, log, authSvc, srv)
	if err != nil {
		return err
	}
	pub := &http.Server{
		Addr:              cfg.Listen,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
		ErrorLog:          slog.NewLogLogger(log.Handler(), slog.LevelWarn),
	}
	if cfg.TLSEnabled() {
		tc := &tls.Config{MinVersion: tls.VersionTLS12}
		if cfg.TLSClientCA != "" {
			pem, err := os.ReadFile(cfg.TLSClientCA)
			if err != nil {
				return fmt.Errorf("read DT_TLS_CLIENT_CA: %w", err)
			}
			pool := x509.NewCertPool()
			if !pool.AppendCertsFromPEM(pem) {
				return errors.New("DT_TLS_CLIENT_CA has no certificates")
			}
			tc.ClientCAs = pool
			tc.ClientAuth = tls.RequireAndVerifyClientCert // Cloudflare Authenticated Origin Pulls
		}
		pub.TLSConfig = tc
	}
	health := &http.Server{
		Addr:              cfg.HealthListen,
		Handler:           httpserver.Health(db, &migrated),
		ReadHeaderTimeout: 5 * time.Second,
	}

	errc := make(chan error, 2)
	go func() {
		log.Info("listening", "addr", cfg.Listen, "tls", cfg.TLSEnabled(), "client_ca", cfg.TLSClientCA != "", "env", cfg.Env, "public_url", cfg.PublicURL)
		var err error
		if cfg.TLSEnabled() {
			err = pub.ListenAndServeTLS(cfg.TLSCert, cfg.TLSKey)
		} else {
			err = pub.ListenAndServe()
		}
		if !errors.Is(err, http.ErrServerClosed) {
			errc <- err
		}
	}()
	go func() {
		log.Info("health listening", "addr", cfg.HealthListen)
		if err := health.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
			errc <- err
		}
	}()

	var wg sync.WaitGroup
	jctx, cancelJobs := context.WithCancel(ctx)
	if !cfg.DisableJobs {
		wg.Add(1)
		go func() { defer wg.Done(); runner.Run(jctx) }()
	}

	var runErr error
	select {
	case <-ctx.Done():
		log.Info("shutting down")
	case runErr = <-errc:
		log.Error("server failed", "err", runErr)
	}
	sctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	_ = pub.Shutdown(sctx)
	_ = health.Shutdown(sctx)
	cancelJobs()
	wg.Wait()
	return runErr
}

// mediaDir is the local photo store (used only without R2): DT_MEDIA_DIR, else media/ next to the backups.
func mediaDir(cfg config.Config) string {
	if d := os.Getenv("DT_MEDIA_DIR"); d != "" {
		return d
	}
	if cfg.Production() {
		return "/srv/dondeturno/media"
	}
	return "media"
}

// listenPort returns ":8080" for ":8080" or "0.0.0.0:8080" ("" when it has no port).
func listenPort(listen string) string {
	if i := strings.LastIndex(listen, ":"); i >= 0 {
		return listen[i:]
	}
	return ""
}
