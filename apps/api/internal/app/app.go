// Package app puts the features together. The command and the tests both use
// it, so a test sees every route that is really served.
package app

import (
	"database/sql"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"

	"threadlink/api/internal/auth"
	"threadlink/api/internal/config"
	"threadlink/api/internal/jobs"
	"threadlink/api/internal/links"
	"threadlink/api/internal/notifications"
	"threadlink/api/internal/previews"
	"threadlink/api/internal/server"
	"threadlink/api/internal/spaces"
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
}

// New builds the API on conn, which has every migration.
func New(conn *sql.DB, cfg config.Config, out Outside, version string, log *slog.Logger) App {
	key := []byte(cfg.JWTSigningKey)
	requireUser := auth.RequireUser(key)
	authService := auth.NewService(auth.NewRepository(conn), key, out.Google)
	previewService := previews.NewService(conn, out.Previews)
	linkService := links.NewService(conn, previewService)
	notificationService := notifications.NewService(conn, cfg.PushIdentity, out.Push, log)
	perPerson := previews.PerPerson()
	inside, always := links.Routes(linkService, perPerson, log)

	return App{
		Handler: server.New(server.Deps{
			DB: conn, Version: version, Log: log,
			Auth: auth.NewHandler(authService, cfg.TestLogin, log),
			Routes: func(r chi.Router) {
				spaces.Routes(spaces.NewService(conn), requireUser, spaces.Options{
					TrustProxy: cfg.TrustProxy, Inside: inside, InsideAlways: always,
				}, log)(r)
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
