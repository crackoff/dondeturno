package email

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSignInText(t *testing.T) {
	m := SignIn("ana@escuela.uy", "https://dondeturno.app/l/K7Q2X9PM", "https://dondeturno.app/")
	if m.To != "ana@escuela.uy" || m.Subject != SignInSubject {
		t.Fatalf("%+v", m)
	}
	for _, want := range []string{"https://dondeturno.app/l/K7Q2X9PM", "15 minutos", "ana@escuela.uy"} {
		if !strings.Contains(m.Text, want) || !strings.Contains(m.HTML, want) {
			t.Fatalf("missing %q", want)
		}
	}
	if !strings.Contains(m.HTML, `href="https://dondeturno.app/terminos"`) || !strings.Contains(m.HTML, "https://dondeturno.app/icon-192.png") {
		t.Fatal("legal links or icon missing")
	}
}

func TestSignInEscapesAddress(t *testing.T) {
	m := SignIn(`"<b>x</b>"@a.uy`, "https://dondeturno.app/l/K7Q2X9PM", "https://dondeturno.app")
	if strings.Contains(m.HTML, "<b>x</b>") {
		t.Fatal("address not escaped in HTML")
	}
}

func TestResendSend(t *testing.T) {
	var got resendRequest
	var auth, idem string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/emails" || r.Method != http.MethodPost {
			http.NotFound(w, r)
			return
		}
		auth, idem = r.Header.Get("Authorization"), r.Header.Get("Idempotency-Key")
		_ = json.NewDecoder(r.Body).Decode(&got)
		w.Write([]byte(`{"id":"re_123"}`))
	}))
	defer srv.Close()
	r := &Resend{APIKey: "re_key", From: "DondeTurno <no-responder@dondeturno.app>", APIBase: srv.URL}
	id, err := r.Send(context.Background(), Message{To: "a@b.uy", Subject: "s", Text: "t", HTML: "<p>h</p>", IdempotencyKey: "email-7"})
	if err != nil || id != "re_123" {
		t.Fatal(id, err)
	}
	if auth != "Bearer re_key" || idem != "email-7" || got.From != r.From || len(got.To) != 1 || got.To[0] != "a@b.uy" || got.HTML != "<p>h</p>" {
		t.Fatalf("%q %q %+v", auth, idem, got)
	}
}

func TestResendErrors(t *testing.T) {
	status := http.StatusUnprocessableEntity
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(status)
		w.Write([]byte(`{"name":"validation_error","message":"bad to"}`))
	}))
	defer srv.Close()
	r := &Resend{APIKey: "k", From: "f@x.uy", APIBase: srv.URL}
	if _, err := r.Send(context.Background(), Message{To: "x"}); !IsPermanent(err) {
		t.Fatalf("422 must be permanent: %v", err)
	}
	status = http.StatusTooManyRequests
	_, err := r.Send(context.Background(), Message{To: "x"})
	if err == nil || IsPermanent(err) {
		t.Fatalf("429 must be retried: %v", err)
	}
	var p *PermanentError
	if errors.As(err, &p) {
		t.Fatal("unexpected permanent")
	}
}

func TestMaskAddress(t *testing.T) {
	for in, want := range map[string]string{"valentina@yogamalvin.uy": "va····@yogamalvin.uy", "a@b.uy": "a····@b.uy", "x": "····"} {
		if got := MaskAddress(in); got != want {
			t.Fatalf("%s → %s, want %s", in, got, want)
		}
	}
}
