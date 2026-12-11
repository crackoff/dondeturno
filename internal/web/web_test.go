package web

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSPA(t *testing.T) {
	h, err := Handler()
	if err != nil {
		t.Fatal(err)
	}
	get := func(p string) (int, string, string) {
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, httptest.NewRequest("GET", p, nil))
		return rec.Code, rec.Header().Get("Cache-Control"), rec.Body.String()
	}
	// Every public page a visitor (or Paddle's reviewer) can open directly: home, pricing, the school
	// placeholder and the legal texts in both languages.
	public := []string{"/", "/precios", "/escuela", "/terminos", "/privacidad", "/reembolsos", "/en/terms", "/en/privacy", "/en/refunds"}
	for _, p := range append(public, "/login", "/admin/nautico-ribera/estudiantes", "/l/K7Q2X9PM", "/g/nautico-ribera") {
		code, cc, body := get(p)
		if code != 200 || cc != "no-cache" || !strings.Contains(body, "<html") {
			t.Errorf("%s: %d %q", p, code, cc)
		}
	}
	if code, _, _ := get("/assets/missing-abc.js"); code != 404 {
		t.Errorf("missing asset: %d", code)
	}
	if code, _, _ := get("/missing.png"); code != 404 {
		t.Errorf("missing file: %d", code)
	}
	if cacheControl("/assets/index-abc.js") != "public, max-age=31536000, immutable" || cacheControl("/sw.js") != "no-cache" {
		t.Error("cache headers")
	}
}
