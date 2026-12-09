// Package apperr is the error type handlers return; the HTTP layer renders it as
// {"error":{"code":"…","message":"…","details":{…}}} with the given status.
package apperr

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
)

// Error is an API error with a stable code.
type Error struct {
	Status  int
	Code    string
	Message string
	Details map[string]any
}

func (e *Error) Error() string { return fmt.Sprintf("%d %s: %s", e.Status, e.Code, e.Message) }

// New builds an error.
func New(status int, code, message string) *Error {
	return &Error{Status: status, Code: code, Message: message}
}

// WithDetails returns a copy with details set.
func (e *Error) WithDetails(d map[string]any) *Error {
	c := *e
	c.Details = d
	return &c
}

// As extracts an *Error from err.
func As(err error) (*Error, bool) {
	var e *Error
	ok := errors.As(err, &e)
	return e, ok
}

// Constructors for each status.
func BadRequest(code, msg string) *Error   { return New(http.StatusBadRequest, code, msg) }
func Forbidden(code, msg string) *Error    { return New(http.StatusForbidden, code, msg) }
func NotFound(code, msg string) *Error     { return New(http.StatusNotFound, code, msg) }
func Conflict(code, msg string) *Error     { return New(http.StatusConflict, code, msg) }
func Gone(code, msg string) *Error         { return New(http.StatusGone, code, msg) }
func Unauthorized(code, msg string) *Error { return New(http.StatusUnauthorized, code, msg) }

// Common errors.
var (
	ErrUnauthenticated  = New(http.StatusUnauthorized, "unauthenticated", "sign in required")
	ErrForbidden        = New(http.StatusForbidden, "forbidden", "not allowed")
	ErrGymNotFound      = New(http.StatusNotFound, "gym_not_found", "gym not found")
	ErrGymSuspended     = New(http.StatusForbidden, "gym_suspended", "gym is suspended")
	ErrNotFound         = New(http.StatusNotFound, "not_found", "not found")
	ErrRateLimited      = New(http.StatusTooManyRequests, "rate_limited", "too many requests, try again later")
	ErrNotImplemented   = New(http.StatusNotImplemented, "not_implemented", "not implemented yet")
	ErrInternal         = New(http.StatusInternalServerError, "internal", "internal error")
	ErrUnsupportedMedia = New(http.StatusUnsupportedMediaType, "unsupported_media_type", "use Content-Type: application/json")
)

// Write renders err as the API error JSON. Errors that are not *Error are logged and become 500 internal.
func Write(w http.ResponseWriter, r *http.Request, err error, log *slog.Logger) {
	e, ok := As(err)
	if !ok {
		if log != nil {
			log.Error("internal error", "method", r.Method, "path", r.URL.Path, "err", err)
		}
		e = ErrInternal
	} else if e.Status >= 500 && e.Status != http.StatusNotImplemented && log != nil {
		log.Error("server error", "method", r.Method, "path", r.URL.Path, "code", e.Code, "err", e.Message)
	}
	body := map[string]any{"code": e.Code, "message": e.Message}
	if len(e.Details) > 0 {
		body["details"] = e.Details
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(e.Status)
	_ = json.NewEncoder(w).Encode(map[string]any{"error": body})
}
