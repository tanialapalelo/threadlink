// Package app puts the features together. The command and the tests both use
// it, so a test sees every route that is really served.
package app

import (
	"context"
	"database/sql"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"threadlink/api/internal/auth"
	"threadlink/api/internal/config"
	"threadlink/api/internal/jobs"
	"threadlink/api/internal/limit"
	"threadlink/api/internal/links"
	"threadlink/api/internal/notifications"
	"threadlink/api/internal/previews"
	"threadlink/api/internal/server"
	"threadlink/api/internal/spaces"
)

const (
	// writesPerMinute is per person, far above what a hand can do.
	writesPerMinute = 120
	// readsPerMinute is per person. A visible page asks a few times a minute.
	readsPerMinute = 600
	// searchesPerMinute is per person, one a second while typing.
	searchesPerMinute = 60
	// sessionsPerMinute is per address, for sign-in, refresh and log out.
	sessionsPerMinute = 60
)

// Outside is what the app needs from other companies. Tests replace it.
type Outside struct {
	Google   auth.GoogleVerifier // nil turns Google sign-in off
	Previews previews.Fetcher
	// Push reaches the push services. It must be the safe client: browsers
	// choose the addresses.
	Push *http.Client
}

// App is the API: its routes, and the work it does between requests.
type App struct {
	Handler http.Handler
	Jobs    *jobs.Runner
	// Clean drops what is kept only for a while, until its context ends.
	Clean func(context.Context)
}

// New builds the API on conn, which has every migration.
func New(conn *sql.DB, cfg config.Config, out Outside, version string, log *slog.Logger) App {
	key := []byte(cfg.JWTSigningKey)
	signedIn := auth.RequireUser(key)
	person := func(r *http.Request) string { return auth.UserID(r.Context()) }
	limits := byKind(
		limit.New(writesPerMinute, time.Minute).By(person),
		limit.New(readsPerMinute, time.Minute).By(person),
		limit.New(searchesPerMinute, time.Minute).By(person))
	requireUser := func(next http.Handler) http.Handler { return signedIn(limits(next)) }
	authService := auth.NewService(auth.NewRepository(conn), key, auth.OnlyFor(out.Google, cfg.AllowedEmails))
	previewService := previews.NewService(conn, out.Previews)
	linkService := links.NewService(conn, previewService)
	notificationService := notifications.NewService(conn, cfg.PushIdentity, out.Push, log)
	perPerson := previews.PerPerson()
	inside, across := links.Routes(linkService, perPerson, log)

	return App{
		Clean: func(ctx context.Context) { previewService.KeepClean(ctx, log) },
		Handler: server.New(server.Deps{
			DB: conn, Version: version, Log: log,
			Auth: limit.New(sessionsPerMinute, time.Minute).By(limit.Address(cfg.TrustProxy))(
				auth.NewHandler(authService, cfg.TestLogin, log)),
			Routes: func(r chi.Router) {
				spaces.Routes(spaces.NewService(conn), requireUser, spaces.Options{
					TrustProxy: cfg.TrustProxy, Inside: inside,
				}, log)(r)
				r.Group(func(r chi.Router) {
					r.Use(requireUser)
					across(r)
				})
				previews.Routes(previewService, requireUser, perPerson, log)(r)
				notifications.Routes(notificationService, requireUser, log)(r)
			},
		}),
		Jobs: jobs.NewRunner(conn, map[string]jobs.Handler{
			links.PreviewJob:  linkService.FillPreview,
			notifications.Job: notificationService.Notify,
		}, log),
	}
}

// byKind counts writes, reads and searches apart.
func byKind(write, read, search func(http.Handler) http.Handler) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		writes, reads, searches := write(next), read(next), search(next)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch {
			case r.Method != http.MethodGet && r.Method != http.MethodHead:
				writes.ServeHTTP(w, r)
			case r.URL.Query().Get("q") != "":
				searches.ServeHTTP(w, r)
			default:
				reads.ServeHTTP(w, r)
			}
		})
	}
}
