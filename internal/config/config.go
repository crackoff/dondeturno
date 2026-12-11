// Package config reads settings from DT_* environment variables (docs/ARCHITECTURE.md §13.1).
package config

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"
)

// Config is the whole runtime configuration.
type Config struct {
	Env          string // "development" (default) or "production"
	PublicURL    string // e.g. https://dondeturno.app, no trailing slash
	Listen       string // main listener, default ":8080"
	HealthListen string // health listener, default "127.0.0.1:8081"

	TLSCert     string
	TLSKey      string
	TLSClientCA string // Cloudflare Authenticated Origin Pulls CA; client certs are required when set

	DBDSN string

	SMSProvider      string // "console" (default outside production) or "twilio"
	TwilioAccountSID string
	TwilioAuthToken  string
	TwilioFrom       string // phone number, or Messaging Service SID starting with "MG"
	TwilioAPIBase    string // override for tests, default https://api.twilio.com
	// School staff sign-in and registration (§5.3).
	GoogleClientID     string // OAuth client of the Google sign-in; Google is offered only when set
	GoogleClientSecret string
	ResendAPIKey       string // email through Resend; unset → logged outside production, email sign-in off in production
	ResendAPIBase      string // override for tests, default https://api.resend.com
	EmailFrom          string // e.g. "DondeTurno <no-responder@dondeturno.app>"
	TurnstileSiteKey   string // Cloudflare Turnstile; unset → no check outside production, school sign-up off in production
	TurnstileSecret    string
	TurnstileVerifyURL string // override for tests

	R2AccountID         string
	R2AccessKeyID       string
	R2SecretAccessKey   string
	R2MediaBucket       string
	R2BackupBucket      string
	MediaURL            string // e.g. https://media.dondeturno.app, no trailing slash
	BackupDir           string // default /srv/dondeturno/backups in production, ./backups otherwise
	LogLevel            string // debug|info|warn|error, default info
	DisableJobs         bool   // DT_DISABLE_JOBS=1: do not start background jobs (tests, one-off runs)
	TrustCFConnectingIP bool   // derived: real client IP from CF-Connecting-IP (production only)

	// Paddle Billing (paid school logo, docs/ARCHITECTURE.md §17). Checkout is offered only when the client
	// token and the price are set; the webhook needs the secret; manage and cancel need the API key.
	PaddleEnv           string // "sandbox" (default) or "production"
	PaddleClientToken   string // client-side token for Paddle.js (test_… in sandbox, live_… in production)
	PaddlePriceID       string // yearly logo price, pri_…
	PaddleAPIKey        string // server-side API key (subscription.write, customer_portal_session.write)
	PaddleWebhookSecret string // secret key of the notification destination, pdl_ntfset_…
	PaddleAPIBase       string // override for tests; default from PaddleEnv
}

// PaddleCheckout reports whether the logo checkout can be offered: client token, price and webhook secret
// (the secret signs the checkout's customData, and only the webhook turns the logo on).
func (c Config) PaddleCheckout() bool {
	return c.PaddleClientToken != "" && c.PaddlePriceID != "" && c.PaddleWebhookSecret != ""
}

// Production reports whether DT_ENV=production.
func (c Config) Production() bool { return c.Env == "production" }

// GoogleEnabled reports whether Google sign-in is configured.
func (c Config) GoogleEnabled() bool { return c.GoogleClientID != "" && c.GoogleClientSecret != "" }

// TurnstileEnabled reports whether the Cloudflare Turnstile check runs (registration and email-link requests).
func (c Config) TurnstileEnabled() bool { return c.TurnstileSiteKey != "" && c.TurnstileSecret != "" }

// EmailEnabled reports whether sign-in emails can go out: through Resend, or to the log outside production.
// Production never logs them: without DT_RESEND_API_KEY school email sign-in is off.
func (c Config) EmailEnabled() bool { return c.ResendAPIKey != "" || !c.Production() }

// CaptchaReady reports whether the requests guarded by Turnstile (registration, email-link requests) may run:
// Turnstile is configured, or this is not production. Production never takes them without the check.
func (c Config) CaptchaReady() bool { return c.TurnstileEnabled() || !c.Production() }

// MissingKey is an unset optional production setting and the school feature that is off without it.
type MissingKey struct{ Key, Off string }

// MissingKeys lists, in production, every unset key of the optional school features (one startup warning
// each). Students' SMS links and phone sign-in never depend on them.
func (c Config) MissingKeys() []MissingKey {
	if !c.Production() {
		return nil
	}
	var out []MissingKey
	add := func(key, val, off string) {
		if val == "" {
			out = append(out, MissingKey{key, off})
		}
	}
	add("DT_RESEND_API_KEY", c.ResendAPIKey, "school email sign-in")
	add("DT_TURNSTILE_SITE_KEY", c.TurnstileSiteKey, "school registration and email-link requests")
	add("DT_TURNSTILE_SECRET", c.TurnstileSecret, "school registration and email-link requests")
	add("DT_GOOGLE_CLIENT_ID", c.GoogleClientID, "Google sign-in")
	add("DT_GOOGLE_CLIENT_SECRET", c.GoogleClientSecret, "Google sign-in")
	return out
}

// TLSEnabled reports whether the main listener serves HTTPS.
func (c Config) TLSEnabled() bool { return c.TLSCert != "" && c.TLSKey != "" }

// CookieSecure reports whether cookies get the Secure flag.
func (c Config) CookieSecure() bool {
	return c.Production() || c.TLSEnabled() || strings.HasPrefix(c.PublicURL, "https://")
}

// PublicOrigin is scheme://host[:port] of PublicURL.
func (c Config) PublicOrigin() string {
	u, err := url.Parse(c.PublicURL)
	if err != nil {
		return c.PublicURL
	}
	return u.Scheme + "://" + u.Host
}

// LinkBase is what SMS links start with (PublicURL, scheme included so every phone linkifies it).
func (c Config) LinkBase() string { return c.PublicURL }

// FromEnv loads the configuration from the process environment.
func FromEnv() (Config, error) { return Load(os.Getenv) }

// Load builds a Config with the given lookup (os.Getenv in production, a map in tests).
func Load(get func(string) string) (Config, error) {
	def := func(k, d string) string {
		if v := strings.TrimSpace(get(k)); v != "" {
			return v
		}
		return d
	}
	c := Config{
		Env:                def("DT_ENV", "development"),
		Listen:             def("DT_LISTEN", ":8080"),
		HealthListen:       def("DT_HEALTH_LISTEN", "127.0.0.1:8081"),
		TLSCert:            get("DT_TLS_CERT"),
		TLSKey:             get("DT_TLS_KEY"),
		TLSClientCA:        get("DT_TLS_CLIENT_CA"),
		DBDSN:              get("DT_DB_DSN"),
		TwilioAccountSID:   get("DT_TWILIO_ACCOUNT_SID"),
		TwilioAuthToken:    get("DT_TWILIO_AUTH_TOKEN"),
		TwilioFrom:         get("DT_TWILIO_FROM"),
		TwilioAPIBase:      def("DT_TWILIO_API_BASE", "https://api.twilio.com"),
		GoogleClientID:     strings.TrimSpace(get("DT_GOOGLE_CLIENT_ID")),
		GoogleClientSecret: strings.TrimSpace(get("DT_GOOGLE_CLIENT_SECRET")),
		ResendAPIKey:       strings.TrimSpace(get("DT_RESEND_API_KEY")),
		ResendAPIBase:      def("DT_RESEND_API_BASE", "https://api.resend.com"),
		EmailFrom:          def("DT_EMAIL_FROM", "DondeTurno <no-responder@dondeturno.app>"),
		TurnstileSiteKey:   strings.TrimSpace(get("DT_TURNSTILE_SITE_KEY")),
		TurnstileSecret:    strings.TrimSpace(get("DT_TURNSTILE_SECRET")),
		TurnstileVerifyURL: def("DT_TURNSTILE_VERIFY_URL", "https://challenges.cloudflare.com/turnstile/v0/siteverify"),
		R2AccountID:        get("DT_R2_ACCOUNT_ID"),
		R2AccessKeyID:      get("DT_R2_ACCESS_KEY_ID"),
		R2SecretAccessKey:  get("DT_R2_SECRET_ACCESS_KEY"),
		R2MediaBucket:      get("DT_R2_MEDIA_BUCKET"),
		R2BackupBucket:     get("DT_R2_BACKUP_BUCKET"),
		LogLevel:           def("DT_LOG_LEVEL", "info"),
		DisableJobs:        get("DT_DISABLE_JOBS") == "1" || get("DT_DISABLE_JOBS") == "true",

		PaddleEnv:           def("DT_PADDLE_ENV", "sandbox"),
		PaddleClientToken:   strings.TrimSpace(get("DT_PADDLE_CLIENT_TOKEN")),
		PaddlePriceID:       strings.TrimSpace(get("DT_PADDLE_PRICE_ID")),
		PaddleAPIKey:        strings.TrimSpace(get("DT_PADDLE_API_KEY")),
		PaddleWebhookSecret: strings.TrimSpace(get("DT_PADDLE_WEBHOOK_SECRET")),
	}
	if c.Env != "development" && c.Env != "production" {
		return c, fmt.Errorf("DT_ENV must be development or production, got %q", c.Env)
	}
	c.PaddleAPIBase = strings.TrimRight(def("DT_PADDLE_API_BASE", PaddleAPIBaseFor(c.PaddleEnv)), "/")
	c.TrustCFConnectingIP = c.Production()
	if c.Production() {
		c.PublicURL = strings.TrimRight(def("DT_PUBLIC_URL", "https://dondeturno.app"), "/")
		c.SMSProvider = def("DT_SMS_PROVIDER", "twilio")
		c.MediaURL = strings.TrimRight(def("DT_MEDIA_URL", "https://media.dondeturno.app"), "/")
		c.BackupDir = def("DT_BACKUP_DIR", "/srv/dondeturno/backups")
	} else {
		c.PublicURL = strings.TrimRight(def("DT_PUBLIC_URL", "http://localhost:8080"), "/")
		c.SMSProvider = def("DT_SMS_PROVIDER", "console")
		c.MediaURL = strings.TrimRight(def("DT_MEDIA_URL", "https://media.dondeturno.app"), "/")
		c.BackupDir = def("DT_BACKUP_DIR", "backups")
	}

	var errs []error
	if c.DBDSN == "" {
		errs = append(errs, errors.New("DT_DB_DSN is required"))
	}
	if (c.TLSCert == "") != (c.TLSKey == "") {
		errs = append(errs, errors.New("DT_TLS_CERT and DT_TLS_KEY must be set together"))
	}
	if c.TLSClientCA != "" && !c.TLSEnabled() {
		errs = append(errs, errors.New("DT_TLS_CLIENT_CA needs DT_TLS_CERT and DT_TLS_KEY"))
	}
	if u, err := url.Parse(c.PublicURL); err != nil || u.Scheme == "" || u.Host == "" {
		errs = append(errs, fmt.Errorf("DT_PUBLIC_URL is not an absolute URL: %q", c.PublicURL))
	}
	switch c.SMSProvider {
	case "console":
		if c.Production() {
			errs = append(errs, errors.New("DT_SMS_PROVIDER=console is not allowed in production"))
		}
	case "twilio":
		if c.TwilioAccountSID == "" || c.TwilioAuthToken == "" || c.TwilioFrom == "" {
			errs = append(errs, errors.New("twilio needs DT_TWILIO_ACCOUNT_SID, DT_TWILIO_AUTH_TOKEN and DT_TWILIO_FROM"))
		}
	default:
		errs = append(errs, fmt.Errorf("DT_SMS_PROVIDER must be console or twilio, got %q", c.SMSProvider))
	}
	if (c.GoogleClientID == "") != (c.GoogleClientSecret == "") {
		errs = append(errs, errors.New("DT_GOOGLE_CLIENT_ID and DT_GOOGLE_CLIENT_SECRET must be set together"))
	}
	if (c.TurnstileSiteKey == "") != (c.TurnstileSecret == "") {
		errs = append(errs, errors.New("DT_TURNSTILE_SITE_KEY and DT_TURNSTILE_SECRET must be set together"))
	}
	switch c.PaddleEnv {
	case "sandbox", "production":
	default:
		errs = append(errs, fmt.Errorf("DT_PADDLE_ENV must be sandbox or production, got %q", c.PaddleEnv))
	}
	if (c.PaddleClientToken == "") != (c.PaddlePriceID == "") {
		errs = append(errs, errors.New("DT_PADDLE_CLIENT_TOKEN and DT_PADDLE_PRICE_ID must be set together"))
	}
	if c.PaddleClientToken != "" && c.PaddleWebhookSecret == "" {
		errs = append(errs, errors.New("DT_PADDLE_CLIENT_TOKEN needs DT_PADDLE_WEBHOOK_SECRET: a payment without the webhook never turns the logo on"))
	}
	if t := c.PaddleClientToken; t != "" && (c.PaddleEnv == "sandbox") != strings.HasPrefix(t, "test_") {
		errs = append(errs, fmt.Errorf("DT_PADDLE_CLIENT_TOKEN does not match DT_PADDLE_ENV=%s (sandbox tokens start with test_)", c.PaddleEnv))
	}
	if c.Production() && (!c.TLSEnabled() || c.TLSClientCA == "") {
		errs = append(errs, errors.New("production needs DT_TLS_CERT, DT_TLS_KEY and DT_TLS_CLIENT_CA"))
	}
	return c, errors.Join(errs...)
}

// PaddleAPIBaseFor returns Paddle's API base URL for an environment.
func PaddleAPIBaseFor(env string) string {
	if env == "production" {
		return "https://api.paddle.com"
	}
	return "https://sandbox-api.paddle.com"
}
