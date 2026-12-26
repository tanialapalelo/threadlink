package previews

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"threadlink/api/internal/auth"
	"threadlink/api/internal/limit"
	"threadlink/api/internal/server"
)

const (
	maxBodyBytes = 16 << 10
	perMinute    = 30
)

// PerPerson limits how often one person can make this server call other
// sites. Every route that does so shares one of these.
func PerPerson() func(http.Handler) http.Handler {
	return limit.New(perMinute, time.Minute).By(func(r *http.Request) string { return auth.UserID(r.Context()) })
}

// Routes adds POST /link-previews, for signed-in people.
func Routes(svc *Service, requireUser, perPerson func(http.Handler) http.Handler, log *slog.Logger) func(chi.Router) {
	return func(r chi.Router) {
		r.With(requireUser, perPerson).Post("/link-previews", func(w http.ResponseWriter, r *http.Request) {
			var req struct {
				URL string `json:"url"`
			}
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes)).Decode(&req); err != nil {
				writeBadURL(w)
				return
			}
			u, err := ParseURL(req.URL)
			if err != nil {
				writeBadURL(w)
				return
			}
			// The access token outlives a deleted account for a few minutes.
			if exists, err := (repository{svc.db}).personExists(r.Context(), auth.UserID(r.Context())); err != nil {
				log.Error("find preview failed", "error", err)
				server.WriteError(w, http.StatusInternalServerError, "internal", "Something went wrong on our side.")
				return
			} else if !exists {
				server.WriteError(w, http.StatusUnauthorized, "signed_out", "Please sign in.")
				return
			}
			p, err := svc.Find(r.Context(), u)
			switch {
			case errors.Is(err, ErrNoAnswer):
				// The domain is still useful. Only that is logged.
				log.Info("no preview", "domain", Domain(u))
			case err != nil:
				log.Error("find preview failed", "error", err)
			}
			server.WriteJSON(w, http.StatusOK, p)
		})
	}
}

func writeBadURL(w http.ResponseWriter) {
	server.WriteError(w, http.StatusBadRequest, "bad_url", "This is not a web address.")
}
