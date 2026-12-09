package alert

import (
	"bytes"
	"context"
	"log/slog"
	"strings"
	"testing"
	"time"
)

func TestLog(t *testing.T) {
	var b bytes.Buffer
	Log{Logger: slog.New(slog.NewJSONHandler(&b, nil))}.Alert(context.Background(), "backup failed: disk full")
	if s := b.String(); !strings.Contains(s, `"level":"ERROR"`) || !strings.Contains(s, `"msg":"ALERT"`) || !strings.Contains(s, "disk full") {
		t.Fatalf("log %s", s)
	}
}

func TestSpike(t *testing.T) {
	s := NewSpike(3, time.Minute)
	t0 := time.Unix(0, 0)
	if f, _ := s.Hit(t0); f {
		t.Fatal()
	}
	if f, _ := s.Hit(t0.Add(2 * time.Minute)); f { // first fell out of the window
		t.Fatal()
	}
	s.Hit(t0.Add(2*time.Minute + time.Second))
	if f, n := s.Hit(t0.Add(2*time.Minute + 2*time.Second)); !f || n != 3 {
		t.Fatalf("fire %v %d", f, n)
	}
	if f, n := s.Hit(t0.Add(2*time.Minute + 3*time.Second)); f || n != 1 {
		t.Fatalf("reset %v %d", f, n)
	}
}
