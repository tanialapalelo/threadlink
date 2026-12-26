package previews

import (
	"encoding/json"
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

// Routes adds POST /link-previews, for signed-in people.
func Routes(svc *Service, requireUser func(http.Handler) http.Handler, log *slog.Logger) func(chi.Router) {
	perPerson := limit.New(perMinute, time.Minute).By(func(r *http.Request) string { return auth.UserID(r.Context()) })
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
			p, err := svc.Find(r.Context(), u)
			if err != nil {
				// The site did not answer. The domain is still useful. The error
				// can hold the full address, so only the domain is logged.
				log.Info("no preview", "domain", Domain(u))
				p = describe(u, Found{})
			}
			server.WriteJSON(w, http.StatusOK, p)
		})
	}
}

func writeBadURL(w http.ResponseWriter) {
	server.WriteError(w, http.StatusBadRequest, "bad_url", "This is not a web address.")
}
