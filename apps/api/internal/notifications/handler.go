package notifications

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"

	"threadlink/api/internal/auth"
	"threadlink/api/internal/server"
)

const maxBodyBytes = 8 << 10

type handler struct {
	svc *Service
	log *slog.Logger
}

// Routes adds /notifications, for signed-in people.
func Routes(svc *Service, requireUser func(http.Handler) http.Handler, log *slog.Logger) func(chi.Router) {
	h := &handler{svc: svc, log: log}
	return func(r chi.Router) {
		r.Route("/notifications", func(r chi.Router) {
			r.Use(requireUser)
			r.Get("/", h.status)
			r.Put("/", h.change)
			r.Post("/devices", h.addDevice)
			// A POST, because the address of a device is a secret and does not
			// belong in a URL.
			r.Post("/devices/remove", h.removeDevice)
		})
	}
}

func (h *handler) status(w http.ResponseWriter, r *http.Request) {
	status, err := h.svc.Status(r.Context(), auth.UserID(r.Context()))
	h.answer(w, status, err)
}

func (h *handler) change(w http.ResponseWriter, r *http.Request) {
	var req Settings
	if !decode(w, r, &req) {
		h.answer(w, nil, ErrBad)
		return
	}
	status, err := h.svc.Change(r.Context(), auth.UserID(r.Context()), req)
	h.answer(w, status, err)
}

// deviceRequest is a browser's PushSubscription as JSON.
type deviceRequest struct {
	Endpoint string `json:"endpoint"`
	Keys     struct {
		P256dh string `json:"p256dh"`
		Auth   string `json:"auth"`
	} `json:"keys"`
}

func (h *handler) addDevice(w http.ResponseWriter, r *http.Request) {
	var req deviceRequest
	if !decode(w, r, &req) {
		h.answer(w, nil, ErrBad)
		return
	}
	h.done(w, h.svc.AddDevice(r.Context(), auth.UserID(r.Context()), req.Endpoint, req.Keys.P256dh, req.Keys.Auth))
}

func (h *handler) removeDevice(w http.ResponseWriter, r *http.Request) {
	var req deviceRequest
	if !decode(w, r, &req) {
		h.answer(w, nil, ErrBad)
		return
	}
	h.done(w, h.svc.RemoveDevice(r.Context(), auth.UserID(r.Context()), req.Endpoint))
}

func (h *handler) done(w http.ResponseWriter, err error) {
	if err != nil {
		h.answer(w, nil, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handler) answer(w http.ResponseWriter, body any, err error) {
	switch {
	case err == nil:
		server.WriteJSON(w, http.StatusOK, body)
	case errors.Is(err, ErrBad):
		server.WriteError(w, http.StatusBadRequest, "bad_request", "The request is missing something or is not valid.")
	case errors.Is(err, ErrNoUser):
		server.WriteError(w, http.StatusUnauthorized, "signed_out", "Please sign in.")
	default:
		h.log.Error("notifications failed", "error", err)
		server.WriteError(w, http.StatusInternalServerError, "internal", "Something went wrong on our side.")
	}
}

func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	return json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes)).Decode(v) == nil
}
