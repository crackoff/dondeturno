package httpserver

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/getkin/kin-openapi/routers"
	"github.com/getkin/kin-openapi/routers/gorillamux"

	"dondeturno/internal/apperr"
)

// Validator checks requests (params and bodies) against the OpenAPI spec before the handlers run.
// Unknown routes pass through (the mux answers 404).
func Validator(spec *openapi3.T, log *slog.Logger) (Middleware, error) {
	router, err := gorillamux.NewRouter(spec)
	if err != nil {
		return nil, err
	}
	opts := &openapi3filter.Options{
		AuthenticationFunc: openapi3filter.NoopAuthenticationFunc,
		MultiError:         false,
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			route, params, err := router.FindRoute(r)
			if err != nil {
				if errors.Is(err, routers.ErrPathNotFound) || errors.Is(err, routers.ErrMethodNotAllowed) {
					next.ServeHTTP(w, r)
					return
				}
				apperr.Write(w, r, err, log)
				return
			}
			if route.Operation != nil && (strings.EqualFold(route.Operation.OperationID, "putMyPhoto") ||
				strings.EqualFold(route.Operation.OperationID, "putSchoolLogo")) {
				// Binary multipart, no parameters: the handler reads and checks it (size → photo_too_large).
				// Validating would buffer the whole body (kin-openapi reads it for the security check).
				next.ServeHTTP(w, r)
				return
			}
			in := &openapi3filter.RequestValidationInput{Request: r, PathParams: params, Route: route, Options: opts}
			if err := openapi3filter.ValidateRequest(context.WithoutCancel(r.Context()), in); err != nil {
				apperr.Write(w, r, validationError(err), log)
				return
			}
			next.ServeHTTP(w, r)
		})
	}, nil
}

// validationError maps kin-openapi errors to API errors. A bad country in a phone pair answers
// phone_country_not_supported (agreed contract); everything else validation_failed.
func validationError(err error) *apperr.Error {
	var mbe *http.MaxBytesError
	if errors.As(err, &mbe) {
		return apperr.New(http.StatusRequestEntityTooLarge, "payload_too_large", "request body too large")
	}
	field := ""
	var se *openapi3.SchemaError
	if errors.As(err, &se) {
		ptr := se.JSONPointer()
		field = strings.Join(ptr, ".")
		if len(ptr) > 0 && ptr[len(ptr)-1] == "country" && se.SchemaField == "enum" {
			return apperr.BadRequest("phone_country_not_supported", "country not supported")
		}
	}
	var re *openapi3filter.RequestError
	msg := err.Error()
	if errors.As(err, &re) {
		if re.Parameter != nil {
			field = re.Parameter.Name
		}
		msg = re.Error()
	}
	if i := strings.Index(msg, "\nSchema:"); i > 0 {
		msg = msg[:i]
	}
	if len(msg) > 300 {
		msg = msg[:300]
	}
	e := apperr.BadRequest("validation_failed", msg)
	if field != "" {
		e = e.WithDetails(map[string]any{"field": field})
	}
	return e
}
