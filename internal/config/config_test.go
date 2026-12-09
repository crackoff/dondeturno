package config

import "testing"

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
	c, err := Load(env(map[string]string{"DT_ENV": "production", "DT_DB_DSN": "x",
		"DT_TLS_CERT": "c", "DT_TLS_KEY": "k", "DT_TLS_CLIENT_CA": "ca",
		"DT_TWILIO_ACCOUNT_SID": "AC", "DT_TWILIO_AUTH_TOKEN": "t", "DT_TWILIO_FROM": "MG1"}))
	if err != nil {
		t.Fatal(err)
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
