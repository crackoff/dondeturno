package config

import (
	"strings"
	"testing"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func TestDefaults(t *testing.T) {
	c, err := Load(env(map[string]string{"DT_DB_DSN": "x"}))
	if err != nil {
		t.Fatal(err)
	}
	if c.Listen != ":8080" || c.HealthListen != "127.0.0.1:8081" || c.SMSProvider != "console" || c.TLSEnabled() ||
		c.CookieSecure() || c.TrustCFConnectingIP || c.PublicOrigin() != "http://localhost:8080" {
		t.Fatalf("%+v", c)
	}
}

func TestProductionRequirements(t *testing.T) {
	if _, err := Load(env(map[string]string{"DT_ENV": "production", "DT_DB_DSN": "x"})); err == nil {
		t.Fatal("production without TLS and Twilio must fail")
	}
	if _, err := Load(env(map[string]string{"DT_ENV": "production", "DT_DB_DSN": "x", "DT_SMS_PROVIDER": "console",
		"DT_TLS_CERT": "c", "DT_TLS_KEY": "k", "DT_TLS_CLIENT_CA": "ca"})); err == nil {
		t.Fatal("console SMS in production must fail")
	}
	prod := map[string]string{"DT_ENV": "production", "DT_DB_DSN": "x",
		"DT_TLS_CERT": "c", "DT_TLS_KEY": "k", "DT_TLS_CLIENT_CA": "ca",
		"DT_TWILIO_ACCOUNT_SID": "AC", "DT_TWILIO_AUTH_TOKEN": "t", "DT_TWILIO_FROM": "MG1"}

	// Without Resend, Turnstile and Google, production starts with those school features off.
	c, err := Load(env(prod))
	if err != nil {
		t.Fatal(err)
	}
	if c.EmailEnabled() || c.CaptchaReady() || c.GoogleEnabled() {
		t.Fatalf("%+v", c)
	}
	var keys []string
	for _, m := range c.MissingKeys() {
		keys = append(keys, m.Key)
	}
	if strings.Join(keys, ",") != "DT_RESEND_API_KEY,DT_TURNSTILE_SITE_KEY,DT_TURNSTILE_SECRET,DT_GOOGLE_CLIENT_ID,DT_GOOGLE_CLIENT_SECRET" {
		t.Fatalf("missing keys %v", keys)
	}

	prod["DT_RESEND_API_KEY"] = "re_x"
	prod["DT_TURNSTILE_SITE_KEY"] = "0x4"
	prod["DT_TURNSTILE_SECRET"] = "0x4s"
	c, err = Load(env(prod))
	if err != nil {
		t.Fatal(err)
	}
	if !c.TurnstileEnabled() || !c.EmailEnabled() || !c.CaptchaReady() || c.GoogleEnabled() || c.EmailFrom == "" {
		t.Fatalf("%+v", c)
	}
	if len(c.MissingKeys()) != 2 {
		t.Fatalf("missing keys %+v", c.MissingKeys())
	}
	if !c.CookieSecure() || !c.TrustCFConnectingIP || c.PublicURL != "https://dondeturno.app" || c.LinkBase() != "https://dondeturno.app" {
		t.Fatalf("%+v", c)
	}
	if _, err := Load(env(map[string]string{"DT_DB_DSN": "x", "DT_TLS_CERT": "c"})); err == nil {
		t.Fatal("cert without key must fail")
	}
	if _, err := Load(env(map[string]string{"DT_ENV": "staging", "DT_DB_DSN": "x"})); err == nil {
		t.Fatal("unknown env must fail")
	}
}

func TestSignInSettingsInPairs(t *testing.T) {
	if _, err := Load(env(map[string]string{"DT_DB_DSN": "x", "DT_GOOGLE_CLIENT_ID": "id"})); err == nil {
		t.Fatal("Google client id without secret must fail")
	}
	if _, err := Load(env(map[string]string{"DT_DB_DSN": "x", "DT_TURNSTILE_SECRET": "s"})); err == nil {
		t.Fatal("Turnstile secret without site key must fail")
	}
	c, err := Load(env(map[string]string{"DT_DB_DSN": "x", "DT_GOOGLE_CLIENT_ID": "id", "DT_GOOGLE_CLIENT_SECRET": "s"}))
	if err != nil {
		t.Fatal(err)
	}
	if !c.GoogleEnabled() || c.TurnstileEnabled() || c.ResendAPIKey != "" {
		t.Fatalf("%+v", c)
	}
}

func TestPaddle(t *testing.T) {
	c, err := Load(env(map[string]string{"DT_DB_DSN": "x"}))
	if err != nil {
		t.Fatal(err)
	}
	if c.PaddleEnv != "sandbox" || c.PaddleAPIBase != "https://sandbox-api.paddle.com" || c.PaddleCheckout() {
		t.Fatalf("defaults %+v", c)
	}
	c, err = Load(env(map[string]string{"DT_DB_DSN": "x", "DT_PADDLE_ENV": "production",
		"DT_PADDLE_CLIENT_TOKEN": "live_abc", "DT_PADDLE_PRICE_ID": "pri_1", "DT_PADDLE_WEBHOOK_SECRET": "pdl_ntfset_x"}))
	if err != nil {
		t.Fatal(err)
	}
	if c.PaddleAPIBase != "https://api.paddle.com" || !c.PaddleCheckout() {
		t.Fatalf("production %+v", c)
	}
	for name, m := range map[string]map[string]string{
		"unknown env":              {"DT_PADDLE_ENV": "live"},
		"token without price":      {"DT_PADDLE_CLIENT_TOKEN": "test_abc"},
		"live token in sandbox":    {"DT_PADDLE_CLIENT_TOKEN": "live_abc", "DT_PADDLE_PRICE_ID": "pri_1"},
		"test token in production": {"DT_PADDLE_ENV": "production", "DT_PADDLE_CLIENT_TOKEN": "test_abc", "DT_PADDLE_PRICE_ID": "pri_1"},
		"checkout without webhook": {"DT_PADDLE_CLIENT_TOKEN": "test_abc", "DT_PADDLE_PRICE_ID": "pri_1"},
	} {
		m["DT_DB_DSN"] = "x"
		if _, err := Load(env(m)); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}
