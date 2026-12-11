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
