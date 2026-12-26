package links

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"threadlink/api/internal/auth"
	"threadlink/api/internal/server"
	"threadlink/api/internal/spaces"
)

const maxBodyBytes = 32 << 10

type handler struct {
	svc *Service
	log *slog.Logger
}

// Routes returns the routes under /spaces/{spaceID}: the ones a closed space
// refuses to write through, and the ones it always accepts. perPerson limits
// sending, because a link makes this server call another site.
func Routes(svc *Service, perPerson func(http.Handler) http.Handler, log *slog.Logger) (inside, always func(chi.Router)) {
	h := &handler{svc: svc, log: log}
	inside = func(r chi.Router) {
		r.Get("/links", h.list)
		r.With(perPerson).Post("/links", h.add)
		r.With(h.requireID).Get("/links/{linkID}", h.get)
		r.With(h.requireID).Put("/links/{linkID}/seen", h.see)
		r.With(h.requireID).Put("/links/{linkID}/note", h.writeNote)
		r.With(h.requireID).Put("/links/{linkID}/saved", h.save)
		r.With(h.requireID).Delete("/links/{linkID}/saved", h.unsave)
		r.With(h.requireID).Post("/links/{linkID}/tags", h.addTag)
		r.With(h.requireID).Delete("/links/{linkID}/tags/{tagID}", h.removeTag)
		r.Get("/saved", h.listSaved)
		r.Get("/tags", h.listTags)
		r.Patch("/tags/{tagID}", h.renameTag)
		r.Delete("/tags/{tagID}", h.deleteTag)
	}
	always = func(r chi.Router) {
		r.With(h.requireID).Delete("/links/{linkID}", h.delete)
		r.With(h.requireID).Delete("/links/{linkID}/note", h.deleteNote)
	}
	return inside, always
}

// requireID answers 404 for anything that cannot be a link's ID.
func (h *handler) requireID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !spaces.IsID(chi.URLParam(r, "linkID")) {
			h.fail(w, "read link", ErrNotFound)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func ids(r *http.Request) (spaceID, userID, linkID string) {
	return chi.URLParam(r, "spaceID"), auth.UserID(r.Context()), chi.URLParam(r, "linkID")
}

// list answers 304 when nothing in the space changed since the last answer, so
// the app can ask often.
func (h *handler) list(w http.ResponseWriter, r *http.Request) {
	spaceID, userID, _ := ids(r)
	// Read before the links: a change in between is then found next time.
	version, err := h.svc.Version(r.Context(), spaceID)
	if err != nil {
		h.fail(w, "list links", err)
		return
	}
	// With the person in it: the two see different answers at one address.
	tag := `"` + version + "." + userID + `"`
	w.Header().Set("ETag", tag)
	// A proxy that compresses the answer puts W/ in front of the tag.
	if strings.TrimPrefix(r.Header.Get("If-None-Match"), "W/") == tag {
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusNotModified)
		return
	}
	q := r.URL.Query()
	page, err := h.svc.List(r.Context(), spaceID, userID, Filter{
		Unseen: q.Get("unseen") == "true",
		From:   q.Get("from"),
		Type:   q.Get("type"),
		TagID:  q.Get("tag"),
		Search: q.Get("q"),
		Count:  q.Get("count") == "true",
		Cursor: q.Get("cursor"),
	})
	h.answer(w, "list links", http.StatusOK, page, err)
}

func (h *handler) add(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID   string   `json:"id"`
		URL  string   `json:"url"`
		Note string   `json:"note"`
		Tags []string `json:"tags"`
	}
	if !decode(w, r, &req) {
		h.fail(w, "add link", ErrBadInput)
		return
	}
	spaceID, userID, _ := ids(r)
	link, err := h.svc.Add(r.Context(), spaceID, userID, NewLink{ID: req.ID, URL: req.URL, Note: req.Note, Tags: req.Tags})
	h.answer(w, "add link", http.StatusCreated, link, err)
}

func (h *handler) get(w http.ResponseWriter, r *http.Request) {
	h.withLink(w, r, "read link", h.svc.Get)
}

func (h *handler) deleteNote(w http.ResponseWriter, r *http.Request) {
	h.withLink(w, r, "delete note", h.svc.DeleteNote)
}

func (h *handler) writeNote(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Text *string `json:"text"`
	}
	if !decode(w, r, &req) || req.Text == nil {
		h.fail(w, "write note", ErrBadInput)
		return
	}
	h.withLink(w, r, "write note", func(ctx context.Context, spaceID, userID, linkID string) (Link, error) {
		return h.svc.WriteNote(ctx, spaceID, userID, linkID, *req.Text)
	})
}

func (h *handler) see(w http.ResponseWriter, r *http.Request) {
	h.done(w, r, "mark link seen", h.svc.See)
}

func (h *handler) delete(w http.ResponseWriter, r *http.Request) {
	h.done(w, r, "delete link", h.svc.Delete)
}

func (h *handler) withLink(w http.ResponseWriter, r *http.Request, doing string,
	do func(ctx context.Context, spaceID, userID, linkID string) (Link, error),
) {
	spaceID, userID, linkID := ids(r)
	link, err := do(r.Context(), spaceID, userID, linkID)
	h.answer(w, doing, http.StatusOK, link, err)
}

func (h *handler) done(w http.ResponseWriter, r *http.Request, doing string,
	do func(ctx context.Context, spaceID, userID, linkID string) error,
) {
	spaceID, userID, linkID := ids(r)
	if err := do(r.Context(), spaceID, userID, linkID); err != nil {
		h.fail(w, doing, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *handler) answer(w http.ResponseWriter, doing string, status int, body any, err error) {
	if err != nil {
		h.fail(w, doing, err)
		return
	}
	server.WriteJSON(w, status, body)
}

func (h *handler) fail(w http.ResponseWriter, doing string, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		spaces.Fail(w, h.log, doing, spaces.ErrNotFound) // the same answer as for an outsider
	case errors.Is(err, ErrBadURL):
		server.WriteError(w, http.StatusBadRequest, "bad_url", "This is not a web address.")
	case errors.Is(err, ErrBadNote):
		server.WriteError(w, http.StatusBadRequest, "note_too_long", "A note can have 1,000 characters.")
	case errors.Is(err, ErrBadTag):
		server.WriteError(w, http.StatusBadRequest, "bad_tag", "A tag has 1 to 30 characters.")
	case errors.Is(err, ErrTagTaken):
		server.WriteError(w, http.StatusConflict, "tag_exists", "You already have a tag with this name.")
	case errors.Is(err, ErrManyTags):
		server.WriteError(w, http.StatusConflict, "too_many_tags", "A link can have 20 tags, and a space 500.")
	case errors.Is(err, ErrTakenID):
		server.WriteError(w, http.StatusConflict, "id_taken", "Another link has this ID.")
	case errors.Is(err, ErrBadInput):
		server.WriteError(w, http.StatusBadRequest, "bad_request", "The request is missing something or is not valid.")
	default:
		spaces.Fail(w, h.log, doing, err)
	}
}

// decode reads a small JSON body into v and reports whether it could.
func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	return json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes)).Decode(v) == nil
}
