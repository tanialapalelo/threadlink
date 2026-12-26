// Package server builds the API's routes and the behaviour they all share.
package server

import (
	"context"
	"database/sql"
	"encoding/json"
	"log/slog"
	"net/http"
	"runtime/debug"
	"time"

	"github.com/go-chi/chi/v5"
)

const healthTimeout = 2 * time.Second

// Deps is what the routes need.
type Deps struct {
	DB      *sql.DB
	Version string // the commit this build came from
	Log     *slog.Logger
	// Auth serves the /auth routes. It is passed in because it uses this
	// package's error writer, so this package cannot import it.
	Auth http.Handler
	// Routes adds a feature's routes, for the same reason.
	Routes func(chi.Router)
}

// New returns the API's handler. Paths have no /api prefix: the reverse proxy,
// or Next.js during development, removes it.
func New(d Deps) http.Handler {
	r := chi.NewRouter()
	r.Use(headers, Recover(d.Log))
	r.NotFound(func(w http.ResponseWriter, _ *http.Request) {
		WriteError(w, http.StatusNotFound, "not_found", "There is nothing at this address.")
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, _ *http.Request) {
		WriteError(w, http.StatusMethodNotAllowed, "method_not_allowed", "This address does not accept that method.")
	})
	r.Get("/health", health(d))
	if d.Auth != nil {
		r.Mount("/auth", d.Auth) // after NotFound, so these routes share its JSON 404
	}
	if d.Routes != nil {
		d.Routes(r)
	}
	return r
}

// headers tells browsers to treat every answer as data, never as a page.
func headers(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		next.ServeHTTP(w, r)
	})
}

func health(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), healthTimeout)
		defer cancel()

		code, status, database := http.StatusOK, "ok", "up"
		if err := d.DB.PingContext(ctx); err != nil {
			d.Log.Warn("health: database does not answer", "error", err)
			code, status, database = http.StatusServiceUnavailable, "degraded", "down"
		}
		WriteJSON(w, code, map[string]string{"status": status, "database": database, "version": d.Version})
	}
}

// Recover turns a panic into a plain 500 and logs the details.
func Recover(log *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			defer func() {
				v := recover()
				if v == nil {
					return
				}
				if v == http.ErrAbortHandler { //nolint:errorlint // a sentinel passed to panic, never wrapped
					panic(v)
				}
				log.Error("panic", "value", v, "method", r.Method, "path", r.URL.Path, "stack", string(debug.Stack()))
				WriteError(w, http.StatusInternalServerError, "internal", "Something went wrong on our side.")
			}()
			next.ServeHTTP(w, r)
		})
	}
}

// WriteError sends the one error shape the API uses: a code for programs and a
// sentence for people.
func WriteError(w http.ResponseWriter, status int, code, message string) {
	WriteJSON(w, status, map[string]string{"error": code, "message": message})
}

// WriteJSON sends body as JSON with the given status.
func WriteJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	// Answers are personal, and a shared computer must not keep them.
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body) // the client is gone if this fails
}
