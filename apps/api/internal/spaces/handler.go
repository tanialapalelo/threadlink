package spaces

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"time"

	"github.com/go-chi/chi/v5"

	"threadlink/api/internal/auth"
	"threadlink/api/internal/limit"
	"threadlink/api/internal/server"
)

const (
	maxBodyBytes     = 4 << 10
	lookupsPerMinute = 10
	// wideLookupsPerMinute is for a whole IPv6 network, which could guess codes
	// from many addresses at once.
	wideLookupsPerMinute = 100
)

// uuidPattern keeps anything that is no ID away from the database.
var uuidPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

// Options is what the routes need from the settings.
type Options struct {
	// TrustProxy takes the client's address from X-Real-IP.
	TrustProxy bool
	// Inside adds other features' routes under /spaces/{spaceID}. Only members
	// reach them, and writes are refused once the space is closed.
	Inside func(chi.Router)
	// InsideAlways is for the few writes that a closed space still accepts:
	// taking away what is your own.
	InsideAlways func(chi.Router)
}

type handler struct {
	svc *Service
	log *slog.Logger
}

// Routes adds /me, /spaces and /invites. requireUser refuses requests without
// a valid access token.
func Routes(svc *Service, requireUser func(http.Handler) http.Handler, o Options, log *slog.Logger) func(chi.Router) {
	h := &handler{svc: svc, log: log}
	narrow := limit.New(lookupsPerMinute, time.Minute).By(limit.Address(o.TrustProxy))
	wide := limit.New(wideLookupsPerMinute, time.Minute).By(limit.WideAddress(o.TrustProxy))
	lookups := func(next http.Handler) http.Handler { return narrow(wide(next)) }
	return func(r chi.Router) {
		// Open to anyone who has a code, so it is limited.
		r.With(lookups).Get("/invites/{code}", h.look)

		r.Group(func(r chi.Router) {
			r.Use(requireUser)
			r.Get("/me", h.me)
			r.Delete("/me", h.deleteAccount)
			r.With(lookups).Post("/invites/{code}/accept", h.accept)
			r.Post("/spaces", h.create)

			// Every route that touches a space goes in here.
			r.Route("/spaces/{spaceID}", func(r chi.Router) {
				r.Use(h.requireMember)
				r.Group(func(r chi.Router) {
					r.Use(h.requireOpen)
					r.Get("/", h.get)
					r.Patch("/", h.rename)
					r.Post("/invite", h.newInvite)
					if o.Inside != nil {
						o.Inside(r)
					}
				})
				r.Post("/leave", h.leave)
				if o.InsideAlways != nil {
					o.InsideAlways(r)
				}
			})
		})
	}
}

type closedKey struct{}

// requireMember is the one check in front of every space route. An outsider
// gets the same answer as for a space that does not exist.
func (h *handler) requireMember(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		spaceID := chi.URLParam(r, "spaceID")
		if !IsID(spaceID) {
			h.fail(w, "check membership", ErrNotFound)
			return
		}
		closed, err := h.svc.membership(r.Context(), spaceID, auth.UserID(r.Context()))
		if err != nil {
			h.fail(w, "check membership", err)
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), closedKey{}, closed)))
	})
}

// requireOpen refuses to change a closed space. It comes after requireMember.
func (h *handler) requireOpen(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Closed unless requireMember said otherwise.
		closed, known := r.Context().Value(closedKey{}).(bool)
		if (closed || !known) && r.Method != http.MethodGet && r.Method != http.MethodHead {
			h.fail(w, "write to a space", ErrClosed)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (h *handler) me(w http.ResponseWriter, r *http.Request) {
	person, err := h.svc.Me(r.Context(), auth.UserID(r.Context()))
	h.answer(w, "read me", http.StatusOK, person, err)
}

func (h *handler) create(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name string `json:"name"`
	}
	if !decode(w, r, &req) {
		h.fail(w, "create space", ErrBadName)
		return
	}
	space, err := h.svc.Create(r.Context(), auth.UserID(r.Context()), req.Name)
	h.answer(w, "create space", http.StatusCreated, space, err)
}

func (h *handler) get(w http.ResponseWriter, r *http.Request) {
	h.withSpace(w, r, "read space", h.svc.Get)
}

func (h *handler) rename(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name *string `json:"name"`
	}
	if !decode(w, r, &req) || req.Name == nil {
		h.fail(w, "rename space", ErrBadName)
		return
	}
	h.withSpace(w, r, "rename space", func(ctx context.Context, spaceID, userID string) (Space, error) {
		return h.svc.Rename(ctx, spaceID, userID, *req.Name)
	})
}

func (h *handler) newInvite(w http.ResponseWriter, r *http.Request) {
	h.withSpace(w, r, "replace invite", h.svc.NewInvite)
}

func (h *handler) leave(w http.ResponseWriter, r *http.Request) {
	h.done(w, "leave space", h.svc.Leave(r.Context(), chi.URLParam(r, "spaceID"), auth.UserID(r.Context())))
}

func (h *handler) deleteAccount(w http.ResponseWriter, r *http.Request) {
	h.done(w, "delete account", h.svc.DeleteAccount(r.Context(), auth.UserID(r.Context())))
}

func (h *handler) done(w http.ResponseWriter, doing string, err error) {
	if err != nil {
		h.fail(w, doing, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handler) withSpace(w http.ResponseWriter, r *http.Request, doing string,
	do func(ctx context.Context, spaceID, userID string) (Space, error),
) {
	space, err := do(r.Context(), chi.URLParam(r, "spaceID"), auth.UserID(r.Context()))
	h.answer(w, doing, http.StatusOK, space, err)
}

func (h *handler) look(w http.ResponseWriter, r *http.Request) {
	preview, err := h.svc.Look(r.Context(), chi.URLParam(r, "code"))
	h.answer(w, "look up invite", http.StatusOK, preview, err)
}

func (h *handler) accept(w http.ResponseWriter, r *http.Request) {
	space, err := h.svc.Accept(r.Context(), auth.UserID(r.Context()), chi.URLParam(r, "code"))
	h.answer(w, "accept invite", http.StatusOK, space, err)
}

func (h *handler) answer(w http.ResponseWriter, doing string, status int, body any, err error) {
	if err != nil {
		h.fail(w, doing, err)
		return
	}
	server.WriteJSON(w, status, body)
}

// fail turns an error into its response. Codes are never logged: they let
// anyone join.
func (h *handler) fail(w http.ResponseWriter, doing string, err error) {
	Fail(w, h.log, doing, err)
}

// Fail is also for the features inside a space, which meet the same errors.
func Fail(w http.ResponseWriter, log *slog.Logger, doing string, err error) {
	switch {
	case errors.Is(err, ErrNoUser):
		server.WriteError(w, http.StatusUnauthorized, "signed_out", "Please sign in.")
	case errors.Is(err, ErrNotFound):
		server.WriteError(w, http.StatusNotFound, "not_found", "There is nothing at this address.")
	case errors.Is(err, ErrInvalidInvite):
		server.WriteError(w, http.StatusNotFound, "invalid_invite", "This invite no longer works.")
	case errors.Is(err, ErrClosed):
		server.WriteError(w, http.StatusConflict, "space_closed", "This space is closed, so it cannot be changed.")
	case errors.Is(err, ErrFull):
		server.WriteError(w, http.StatusConflict, "space_full", "This space already has two people.")
	case errors.Is(err, ErrAlreadyInSpace):
		server.WriteError(w, http.StatusConflict, "already_in_space", "You are already in a space.")
	case errors.Is(err, ErrBadName):
		server.WriteError(w, http.StatusBadRequest, "bad_request", "The request is missing something or is not valid.")
	default:
		log.Error(doing+" failed", "error", err)
		server.WriteError(w, http.StatusInternalServerError, "internal", "Something went wrong on our side.")
	}
}

// IsID reports whether text has the form of an ID.
func IsID(text string) bool { return uuidPattern.MatchString(text) }

// decode reads a small JSON body into v and reports whether it could.
func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	return json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes)).Decode(v) == nil
}
