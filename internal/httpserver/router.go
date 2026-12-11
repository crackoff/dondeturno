// Package httpserver assembles the HTTP handler: API (generated strict server + middleware) and the SPA.
package httpserver

import (
	"context"
	"database/sql"
	"log/slog"
	"net/http"
	"strings"
	"sync/atomic"
	"time"

	"dondeturno/internal/api"
	"dondeturno/internal/apperr"
	"dondeturno/internal/auth"
	"dondeturno/internal/config"
	"dondeturno/internal/web"
)

// APIBase is the prefix of every API path.
const APIBase = "/api/v1"

// Handler builds the public handler.
//
//	/api/v1/*               RequestInfo → CSRF → LimitBody → Session → Authorize → Validator → generated routes
//	                        (+ the OAuth redirect handlers, GET /api/v1/auth/oauth/{provider}/start|callback)
//	POST /webhooks/paddle   Paddle notifications (signature-checked, no session or CSRF)
//	/*                      embedded SPA
//
// Every response gets Recover, Logging and SecurityHeaders.
func Handler(cfg config.Config, log *slog.Logger, authSvc *auth.Service, srv *api.Server) (http.Handler, error) {
	writeErr := func(w http.ResponseWriter, r *http.Request, err error) { apperr.Write(w, r, err, log) }
	multipart := MultipartPath

	spec, err := api.GetSwagger()
	if err != nil {
		return nil, err
	}
	validate, err := Validator(spec, log)
	if err != nil {
		return nil, err
	}

	apiMux := http.NewServeMux()
	strict := api.NewStrictHandlerWithOptions(srv, nil, api.StrictHTTPServerOptions{
		RequestErrorHandlerFunc: func(w http.ResponseWriter, r *http.Request, err error) {
			writeErr(w, r, apperr.BadRequest("bad_request", err.Error()))
		},
		ResponseErrorHandlerFunc: writeErr,
	})
	api.HandlerWithOptions(strict, api.StdHTTPServerOptions{
		BaseURL:    APIBase,
		BaseRouter: apiMux,
		ErrorHandlerFunc: func(w http.ResponseWriter, r *http.Request, err error) {
			writeErr(w, r, apperr.BadRequest("bad_request", err.Error()))
		},
	})
	// OAuth sign-in (§5.3) is a browser redirect flow, not JSON: plain handlers outside the OpenAPI spec.
	apiMux.Handle("GET "+APIBase+"/auth/oauth/{provider}/start", authSvc.OAuthStart(APIBase, log))
	apiMux.Handle("GET "+APIBase+"/auth/oauth/{provider}/callback", authSvc.OAuthCallback(APIBase, log))
	apiMux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) { writeErr(w, r, apperr.ErrNotFound) })

	apiHandler := Chain(apiMux,
		CSRF(cfg, multipart, log),
		LimitBody(multipart),
		authSvc.SessionMiddleware(writeErr),
		authSvc.AuthorizeMiddleware(APIBase, writeErr),
		validate,
		noStore,
	)

	spa, err := web.Handler()
	if err != nil {
		return nil, err
	}
	root := http.NewServeMux()
	root.Handle("/api/", apiHandler)
	root.HandleFunc("POST /webhooks/paddle", srv.PaddleWebhook)
	root.Handle("/media/", localMedia(srv))
	root.Handle("/", spa)

	return Chain(root,
		RequestInfo(cfg),
		Alert5xx(srv.Alert),
		Recover(log),
		Logging(log),
		SecurityHeaders(cfg),
	), nil
}

// MultipartPath reports the API paths that take multipart/form-data uploads: PUT /me/photo and
// PUT /admin/{slug}/logo.
func MultipartPath(path string) bool {
	if path == APIBase+"/me/photo" {
		return true
	}
	rest, ok := strings.CutPrefix(path, APIBase+"/admin/")
	if !ok {
		return false
	}
	slug, tail, ok := strings.Cut(rest, "/")
	return ok && slug != "" && tail == "logo"
}

// noStore keeps API responses out of caches.
func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

// Health serves /healthz (process up) and /readyz (DB reachable and migrations done) for the local listener.
func Health(db *sql.DB, migrated *atomic.Bool) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Write([]byte("ok\n"))
	})
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if !migrated.Load() {
			http.Error(w, "migrations pending", http.StatusServiceUnavailable)
			return
		}
		if err := db.PingContext(ctx); err != nil {
			http.Error(w, "db: "+err.Error(), http.StatusServiceUnavailable)
			return
		}
		w.Write([]byte("ready\n"))
	})
	return mux
}

// localMedia serves /media/{key} when photos use the local store (no R2, development); else 404.
func localMedia(srv *api.Server) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if h, ok := srv.Media.(http.Handler); ok {
			h.ServeHTTP(w, r)
			return
		}
		http.NotFound(w, r)
	})
}
