package auth

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"threadlink/api/internal/server"
)

const (
	cookieName = "threadlink_refresh_token"
	// The path the browser sees. The reverse proxy removes /api before the
	// API is reached, but the browser matches cookies against its own path.
	cookiePath = "/api/auth"

	// clientHeader must be "web" on the routes that read the cookie. A plain
	// form on another site cannot send it.
	clientHeader = "X-ThreadLink-Client"

	maxBodyBytes = 64 << 10
)

type handler struct {
	svc *Service
	log *slog.Logger
}

// NewHandler returns the /auth routes, without the /auth prefix. The test
// sign-in route exists only when testLogin is true.
func NewHandler(svc *Service, testLogin bool, log *slog.Logger) http.Handler {
	h := &handler{svc: svc, log: log}
	r := chi.NewRouter()
	r.Group(func(r chi.Router) {
		r.Use(requireWebClient)
		r.Post("/google", h.google)
		r.Post("/refresh", h.refresh)
		r.Post("/logout", h.logout)
	})
	if testLogin {
		r.Post("/test-login", h.testLogin)
	}
	return r
}

// requireWebClient refuses a request without the web app's header before
// anything else happens.
func requireWebClient(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get(clientHeader) != "web" {
			server.WriteError(w, http.StatusForbidden, "client_header_required", "This request must come from the ThreadLink web app.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (h *handler) google(w http.ResponseWriter, r *http.Request) {
	var req struct {
		IDToken string `json:"id_token"`
	}
	if !decode(w, r, &req) || req.IDToken == "" {
		writeBadRequest(w)
		return
	}
	session, err := h.svc.SignInWithGoogle(r.Context(), req.IDToken)
	switch {
	case errors.Is(err, ErrGoogleOff):
		server.WriteError(w, http.StatusServiceUnavailable, "google_sign_in_off", "Google sign-in is not set up on this server.")
	case errors.Is(err, ErrNotInvited):
		server.WriteError(w, http.StatusForbidden, "not_invited", "ThreadLink is only open to invited testers for now.")
	case errors.Is(err, ErrInvalidGoogleToken):
		h.log.Info("google sign-in refused", "error", err)
		server.WriteError(w, http.StatusUnauthorized, "invalid_google_token", "Google could not confirm who you are. Please try again.")
	case err != nil:
		h.internalError(w, "google sign-in", err)
	default:
		writeSession(w, session)
	}
}

func (h *handler) testLogin(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name string `json:"name"`
	}
	if !decode(w, r, &req) {
		writeBadRequest(w)
		return
	}
	session, err := h.svc.SignInForTest(r.Context(), req.Name)
	switch {
	case errors.Is(err, ErrBadTestName):
		writeBadRequest(w)
	case err != nil:
		h.internalError(w, "test sign-in", err)
	default:
		writeSession(w, session)
	}
}

func (h *handler) refresh(w http.ResponseWriter, r *http.Request) {
	session, err := h.svc.Refresh(r.Context(), cookieValue(r))
	switch {
	case errors.Is(err, ErrNoSession):
		server.WriteError(w, http.StatusUnauthorized, "session_expired", "Your session has ended. Please sign in again.")
	case err != nil:
		h.internalError(w, "refresh", err)
	default:
		writeSession(w, session)
	}
}

func (h *handler) logout(w http.ResponseWriter, r *http.Request) {
	// On failure the cookie stays, so logging out again can still revoke it.
	if err := h.svc.Logout(r.Context(), cookieValue(r)); err != nil {
		h.internalError(w, "logout", err)
		return
	}
	setCookie(w, "", time.Unix(0, 0))
	w.WriteHeader(http.StatusNoContent)
}

func (h *handler) internalError(w http.ResponseWriter, doing string, err error) {
	h.log.Error(doing+" failed", "error", err)
	server.WriteError(w, http.StatusInternalServerError, "internal", "Something went wrong on our side.")
}

// decode reads a small JSON body into v and reports whether it could.
func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	return json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes)).Decode(v) == nil
}

func writeBadRequest(w http.ResponseWriter) {
	server.WriteError(w, http.StatusBadRequest, "bad_request", "The request is missing something or is not valid.")
}

func writeSession(w http.ResponseWriter, s Session) {
	setCookie(w, s.RefreshToken, s.ExpiresAt)
	server.WriteJSON(w, http.StatusOK, map[string]string{"access_token": s.AccessToken})
}

func cookieValue(r *http.Request) string {
	c, err := r.Cookie(cookieName)
	if err != nil {
		return ""
	}
	return c.Value
}

// setCookie sets the refresh cookie, or clears it when value is empty. It has
// no Domain, so only this host receives it.
func setCookie(w http.ResponseWriter, value string, expires time.Time) {
	c := &http.Cookie{
		Name:     cookieName,
		Value:    value,
		Path:     cookiePath,
		Expires:  expires,
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteStrictMode,
	}
	if value == "" {
		c.MaxAge = -1
	}
	http.SetCookie(w, c)
}
