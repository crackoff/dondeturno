package auth

import (
	"strings"
	"testing"
	"time"
)

func TestCodes(t *testing.T) {
	seen := map[string]bool{}
	for range 1000 {
		c := NewCode()
		if len(c) != CodeLen || NormalizeCode(c) != c {
			t.Fatalf("bad code %q", c)
		}
		for _, r := range c {
			if !strings.ContainsRune(crockford, r) {
				t.Fatalf("bad char in %q", c)
			}
		}
		seen[c] = true
	}
	if len(seen) < 999 {
		t.Fatalf("codes repeat: %d unique", len(seen))
	}
	for in, want := range map[string]string{
		"k7q2x9pm":   "K7Q2X9PM",
		"K7Q2-X9PM":  "K7Q2X9PM",
		" k7q2x9pm ": "K7Q2X9PM",
		"OOIILL00":   "00111100",
		"K7Q2X9P":    "",
		"K7Q2X9PMM":  "",
		"K7Q2X9PU":   "",
		"K7Q2X9P!":   "",
	} {
		if got := NormalizeCode(in); got != want {
			t.Errorf("NormalizeCode(%q) = %q, want %q", in, got, want)
		}
	}
	if a, b := NewSessionToken(), NewSessionToken(); a == b || len(a) != 43 {
		t.Fatalf("session tokens %q %q", a, b)
	}
}

func TestLimiter(t *testing.T) {
	now := time.Unix(1_000_000, 0)
	l := NewLimiter(func() time.Time { return now })
	for i := range 3 {
		if !l.Allow("k", 3, time.Hour) {
			t.Fatalf("hit %d denied", i)
		}
	}
	if l.Allow("k", 3, time.Hour) {
		t.Fatal("4th hit allowed")
	}
	if !l.Allow("other", 3, time.Hour) {
		t.Fatal("keys are not independent")
	}
	now = now.Add(time.Hour + time.Second)
	if !l.Allow("k", 3, time.Hour) {
		t.Fatal("window did not slide")
	}
}

func TestAdminOnly(t *testing.T) {
	for path, want := range map[string]bool{
		"":                       false,
		"students":               false,
		"students/5":             false,
		"students/5/hold":        true,
		"students/5/unhold":      true,
		"students/5/resend-link": false,
		"students/5/schedules":   false,
		"staff":                  true,
		"staff/3":                true,
		"activities":             false,
		"sessions/4/roster":      false,
	} {
		var parts []string
		if path != "" {
			parts = strings.Split(path, "/")
		}
		if got := adminOnly(parts); got != want {
			t.Errorf("adminOnly(%q) = %v, want %v", path, got, want)
		}
	}
}
