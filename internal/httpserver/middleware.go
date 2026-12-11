package httpserver

import (
	"fmt"
	"log/slog"
	"mime"
	"net"
	"net/http"
	"net/url"
	"runtime/debug"
	"strings"
	"time"

	"dondeturno/internal/alert"
	"dondeturno/internal/apperr"
	"dondeturno/internal/auth"
	"dondeturno/internal/config"
)

// Middleware wraps a handler.
type Middleware func(http.Handler) http.Handler

// Chain applies middlewares so the first one is the outermost.
func Chain(h http.Handler, m ...Middleware) http.Handler {
	for i := len(m) - 1; i >= 0; i-- {
		h = m[i](h)
	}
	return h
}

type statusWriter struct {
	http.ResponseWriter
	status int
	bytes  int
}

func (w *statusWriter) WriteHeader(code int) {
	if w.status == 0 {
		w.status = code
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *statusWriter) Write(b []byte) (int, error) {
	if w.status == 0 {
		w.status = http.StatusOK
	}
	n, err := w.ResponseWriter.Write(b)
	w.bytes += n
	return n, err
}

func (w *statusWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

// Recover turns panics into 500 internal.
func Recover(log *slog.Logger) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			defer func() {
				if p := recover(); p != nil {
					if p == http.ErrAbortHandler {
						panic(p)
					}
					log.Error("panic", "method", r.Method, "path", r.URL.Path, "panic", fmt.Sprint(p), "stack", string(debug.Stack()))
					apperr.Write(w, r, apperr.ErrInternal, nil)
				}
			}()
			next.ServeHTTP(w, r)
		})
	}
}

// Logging writes one JSON line per request (static assets at debug level).
func Logging(log *slog.Logger) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			sw := &statusWriter{ResponseWriter: w}
			next.ServeHTTP(sw, r)
			if sw.status == 0 {
				sw.status = http.StatusOK
			}
			level := slog.LevelInfo
			if !strings.HasPrefix(r.URL.Path, "/api/") && sw.status < 400 {
				level = slog.LevelDebug
			}
			if sw.status >= 500 {
				level = slog.LevelError
			}
			log.Log(r.Context(), level, "http",
				"method", r.Method, "path", r.URL.Path, "status", sw.status,
				"ms", time.Since(start).Milliseconds(), "bytes", sw.bytes,
				"ip", auth.RequestInfoFrom(r.Context()).IP)
		})
	}
}

// RequestInfo stores the client IP and user agent for handlers. The IP comes from CF-Connecting-IP only
// when cfg.TrustCFConnectingIP (production behind Cloudflare with Authenticated Origin Pulls).
func RequestInfo(cfg config.Config) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ri := &auth.RequestInfo{IP: ClientIP(r, cfg.TrustCFConnectingIP), UserAgent: r.UserAgent()}
			next.ServeHTTP(w, r.WithContext(auth.WithRequestInfo(r.Context(), ri)))
		})
	}
}

// ClientIP returns the real client IP.
func ClientIP(r *http.Request, trustCF bool) string {
	if trustCF {
		if ip := strings.TrimSpace(r.Header.Get("CF-Connecting-IP")); ip != "" && net.ParseIP(ip) != nil {
			return ip
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// Paddle.js (logo checkout, §17) loads from Paddle's CDN and opens the checkout in a frame from buy.paddle.com
// (sandbox-buy.paddle.com in the sandbox).
const (
	paddleScripts = "https://cdn.paddle.com"
	paddleHosts   = "https://*.paddle.com"
)

// turnstileOrigin serves the Cloudflare Turnstile script and its iframe (school registration, email sign-in).
const turnstileOrigin = "https://challenges.cloudflare.com"

// SecurityHeaders sets CSP and the other security headers on every response (§14). Turnstile's origin is allowed
// when Turnstile is configured, Paddle's hosts when the logo checkout is.
func SecurityHeaders(cfg config.Config) Middleware {
	scripts, frames, styles, fonts, conns := "'self'", "'self'", "'self' 'unsafe-inline'", "'self'", "'self'"
	imgs := "'self' data: blob: " + originOf(cfg.MediaURL)
	permissions := "camera=(), microphone=(), geolocation=(), payment=()"
	if cfg.TurnstileEnabled() {
		scripts += " " + turnstileOrigin
		frames += " " + turnstileOrigin
	}
	if cfg.PaddleClientToken != "" {
		scripts += " " + paddleScripts
		styles += " " + paddleScripts
		fonts += " " + paddleScripts
		imgs += " " + paddleHosts
		conns += " " + paddleHosts
		frames += " " + paddleHosts
		// payment: Apple Pay / Google Pay inside Paddle's checkout frame.
		permissions = `camera=(), microphone=(), geolocation=(), payment=("https://buy.paddle.com" "https://sandbox-buy.paddle.com")`
	}
	csp := strings.Join([]string{
		"default-src 'self'",
		"script-src " + scripts,
		"frame-src " + frames,
		"style-src " + styles,
		"img-src " + imgs,
		"font-src " + fonts,
		"connect-src " + conns,
		"manifest-src 'self'",
		"worker-src 'self'",
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
		"frame-ancestors 'none'",
	}, "; ")
	hsts := cfg.Production() || cfg.TLSEnabled()
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			h := w.Header()
			h.Set("Content-Security-Policy", csp)
			h.Set("X-Content-Type-Options", "nosniff")
			h.Set("Referrer-Policy", "same-origin")
			h.Set("X-Frame-Options", "DENY")
			h.Set("Cross-Origin-Opener-Policy", "same-origin")
			h.Set("Permissions-Policy", permissions)
			if hsts {
				h.Set("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
			}
			next.ServeHTTP(w, r)
		})
	}
}

// CSRF protects mutations (§5.2): the Origin (or Sec-Fetch-Site) must be our own site, and a request body
// must be application/json — except multipart paths, which take multipart/form-data. Cross-site HTML forms
// always send a non-JSON Content-Type, and fetch from other origins sends a foreign Origin.
func CSRF(cfg config.Config, multipart func(path string) bool, log *slog.Logger) Middleware {
	allowed := cfg.PublicOrigin()
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.Method {
			case http.MethodGet, http.MethodHead, http.MethodOptions:
				next.ServeHTTP(w, r)
				return
			}
			if origin := r.Header.Get("Origin"); origin != "" {
				if !originAllowed(origin, allowed, cfg.Production()) {
					apperr.Write(w, r, apperr.Forbidden("forbidden", "origin not allowed"), log)
					return
				}
			} else if site := r.Header.Get("Sec-Fetch-Site"); site != "" && site != "same-origin" && site != "none" {
				apperr.Write(w, r, apperr.Forbidden("forbidden", "cross-site request"), log)
				return
			}
			ct := r.Header.Get("Content-Type")
			hasBody := r.ContentLength > 0 || len(r.TransferEncoding) > 0
			if ct != "" || hasBody {
				mt, _, _ := mime.ParseMediaType(ct)
				want := "application/json"
				if r.Method == http.MethodPut && multipart(r.URL.Path) { // uploads only; DELETE stays JSON
					want = "multipart/form-data"
				}
				if mt != want {
					apperr.Write(w, r, apperr.New(http.StatusUnsupportedMediaType, "unsupported_media_type", "use Content-Type: "+want), log)
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

func originAllowed(origin, allowed string, production bool) bool {
	if origin == allowed {
		return true
	}
	if production {
		return false
	}
	u, err := url.Parse(origin)
	if err != nil {
		return false
	}
	h := u.Hostname()
	return h == "localhost" || h == "127.0.0.1" || h == "::1"
}

// LimitBody caps request bodies (JSON 64 KB; multipart paths 2 MB, the handler enforces the 1 MB image limit).
func LimitBody(multipart func(path string) bool) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Body != nil {
				limit := int64(64 << 10)
				if r.Method == http.MethodPut && multipart(r.URL.Path) {
					limit = 2 << 20
				}
				r.Body = http.MaxBytesReader(w, r.Body, limit)
			}
			next.ServeHTTP(w, r)
		})
	}
}

// originOf returns scheme://host[:port] of a URL (CSP sources with a path match only that path).
func originOf(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return raw
	}
	return u.Scheme + "://" + u.Host
}

// Alert5xx logs an ALERT on 5xx spikes (10 server errors within 5 minutes; 501 not_implemented ignored).
// Each 5xx is also logged on its own by Logging.
func Alert5xx(n alert.Notifier) Middleware {
	spike := alert.NewSpike(10, 5*time.Minute)
	return func(next http.Handler) http.Handler {
		if n == nil {
			return next
		}
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			sw := &statusWriter{ResponseWriter: w}
			next.ServeHTTP(sw, r)
			if sw.status >= 500 && sw.status != http.StatusNotImplemented {
				if fire, cnt := spike.Hit(time.Now()); fire {
					n.Alert(r.Context(), fmt.Sprintf("5xx spike: %d server errors in 5 min (last: %s %s → %d)", cnt, r.Method, r.URL.Path, sw.status))
				}
			}
		})
	}
}
