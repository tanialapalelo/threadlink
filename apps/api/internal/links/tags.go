package links

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"threadlink/api/internal/spaces"
)

// Tag is a word that both people sort links by.
type Tag struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// TagCount is a tag and how many links have it.
type TagCount struct {
	Tag
	Links int `json:"links"`
}

// Tags returns the space's tags, the most used first.
func (s *Service) Tags(ctx context.Context, spaceID string) ([]TagCount, error) {
	return s.repo().tags(ctx, spaceID)
}

// AddTag puts a tag on a link, and makes the tag if the space has none with
// this name.
func (s *Service) AddTag(ctx context.Context, spaceID, userID, linkID, name string) (Link, error) {
	name, err := cleanTag(name)
	if err != nil {
		return Link{}, err
	}
	return s.change(ctx, spaceID, userID, linkID, spaces.Touch, func(r repository) error {
		if err := r.addTag(ctx, spaceID, linkID, name); err != nil {
			return err
		}
		// Both people can add tags at once, but Touch makes them take turns.
		return r.checkTags(ctx, spaceID, linkID)
	})
}

// RemoveTag takes a tag off one link. The tag stays.
func (s *Service) RemoveTag(ctx context.Context, spaceID, userID, linkID, tagID string) (Link, error) {
	return s.change(ctx, spaceID, userID, linkID, spaces.Touch, func(r repository) error {
		return r.removeTag(ctx, linkID, tagID)
	})
}

// RenameTag changes a tag on all its links.
func (s *Service) RenameTag(ctx context.Context, spaceID, tagID, name string) error {
	name, err := cleanTag(name)
	if err != nil {
		return err
	}
	return s.inTx(ctx, func(r repository) error {
		if err := spaces.Touch(ctx, r.db, spaceID); err != nil {
			return err
		}
		return r.renameTag(ctx, spaceID, tagID, name)
	})
}

// DeleteTag takes a tag off every link. The links stay.
func (s *Service) DeleteTag(ctx context.Context, spaceID, tagID string) error {
	return s.inTx(ctx, func(r repository) error {
		if err := spaces.Touch(ctx, r.db, spaceID); err != nil {
			return err
		}
		return r.deleteTag(ctx, spaceID, tagID)
	})
}

func cleanTag(name string) (string, error) {
	name = strings.Join(strings.Fields(spaces.WithoutBidi(name)), " ")
	if !strings.ContainsFunc(name, spaces.IsVisible) || utf8.RuneCountInString(name) > maxTagLength || strings.ContainsFunc(name, unicode.IsControl) {
		return "", ErrBadTag
	}
	return name, nil
}

func cleanTags(names []string) ([]string, error) {
	if len(names) > maxTagsPerLink {
		return nil, ErrManyTags
	}
	clean := make([]string, len(names))
	for i, name := range names {
		var err error
		if clean[i], err = cleanTag(name); err != nil {
			return nil, err
		}
	}
	return clean, nil
}

func (r repository) tags(ctx context.Context, spaceID string) ([]TagCount, error) {
	tags := []TagCount{}
	err := r.each(ctx, "read tags", func(rows *sql.Rows) error {
		var t TagCount
		err := rows.Scan(&t.ID, &t.Name, &t.Links)
		tags = append(tags, t)
		return err
	}, `SELECT t.id, t.name, count(lt.link_id) FROM tags t LEFT JOIN link_tags lt ON lt.tag_id = t.id
	    WHERE t.space_id = $1 GROUP BY t.id ORDER BY count(lt.link_id) DESC, lower(t.name)`, spaceID)
	return tags, err
}

func (r repository) addTag(ctx context.Context, spaceID, linkID, name string) error {
	// The no-op update makes RETURNING give a tag that is there already, with
	// the name as it was first written.
	_, err := r.exec(ctx, "add tag",
		`WITH tag AS (
		     INSERT INTO tags (space_id, name) VALUES ($1, $3)
		     ON CONFLICT (space_id, lower(name)) DO UPDATE SET name = tags.name RETURNING id)
		 INSERT INTO link_tags (link_id, tag_id) SELECT $2, id FROM tag ON CONFLICT DO NOTHING`, spaceID, linkID, name)
	return err
}

// checkTags refuses what addTag just did when there are too many tags, on the
// link or in the space.
func (r repository) checkTags(ctx context.Context, spaceID, linkID string) error {
	var onLink, inSpace int
	err := r.db.QueryRowContext(ctx,
		`SELECT (SELECT count(*) FROM link_tags WHERE link_id = $1), (SELECT count(*) FROM tags WHERE space_id = $2)`,
		linkID, spaceID).Scan(&onLink, &inSpace)
	if err != nil {
		return fmt.Errorf("count tags: %w", err)
	}
	if onLink > maxTagsPerLink || inSpace > maxTags {
		return ErrManyTags
	}
	return nil
}

func (r repository) removeTag(ctx context.Context, linkID, tagID string) error {
	_, err := r.exec(ctx, "remove tag", `DELETE FROM link_tags WHERE link_id = $1 AND tag_id = $2`, linkID, tagID)
	return err
}

func (r repository) renameTag(ctx context.Context, spaceID, tagID, name string) error {
	n, err := r.exec(ctx, "rename tag", `UPDATE tags SET name = $3 WHERE id = $1 AND space_id = $2`, tagID, spaceID, name)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" { // unique violation
		return ErrTagTaken
	}
	if err == nil && n == 0 {
		return ErrNotFound
	}
	return err
}

func (r repository) deleteTag(ctx context.Context, spaceID, tagID string) error {
	n, err := r.exec(ctx, "delete tag", `DELETE FROM tags WHERE id = $1 AND space_id = $2`, tagID, spaceID)
	if err == nil && n == 0 {
		return ErrNotFound
	}
	return err
}

// Save puts a link on this person's own list.
func (s *Service) Save(ctx context.Context, spaceID, userID, linkID string) (Link, error) {
	return s.change(ctx, spaceID, userID, linkID, spaces.Touch, func(r repository) error {
		_, err := r.exec(ctx, "save link",
			`INSERT INTO saves (link_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, linkID, userID)
		return err
	})
}

// Unsave takes a link off this person's list.
func (s *Service) Unsave(ctx context.Context, spaceID, userID, linkID string) (Link, error) {
	return s.change(ctx, spaceID, userID, linkID, spaces.Touch, func(r repository) error {
		_, err := r.exec(ctx, "unsave link", `DELETE FROM saves WHERE link_id = $1 AND user_id = $2`, linkID, userID)
		return err
	})
}

// SavedPage is part of a person's own list, the last saved first.
type SavedPage struct {
	Links []Link  `json:"links"`
	Next  *string `json:"next"`
}

// Saved returns one page of the links this person saved.
func (s *Service) Saved(ctx context.Context, spaceID, userID, after string) (SavedPage, error) {
	from, err := parseCursor(after)
	if err != nil {
		return SavedPage{}, err
	}
	places, err := s.repo().saved(ctx, spaceID, userID, from, pageSize+1)
	if err != nil {
		return SavedPage{}, err
	}
	var page SavedPage
	if len(places) > pageSize {
		places = places[:pageSize]
		next := places[pageSize-1].String()
		page.Next = &next
	}
	ids := make([]string, len(places))
	for i, p := range places {
		ids[i] = p.id
	}
	page.Links, err = s.repo().inOrder(ctx, spaceID, userID, ids)
	return page, err
}

// saved returns which links the person saved, and when.
func (r repository) saved(ctx context.Context, spaceID, userID string, after *cursor, limit int) ([]cursor, error) {
	var afterAt, afterID any
	if after != nil {
		afterAt, afterID = after.at, after.id
	}
	var places []cursor
	err := r.each(ctx, "read saved links", func(rows *sql.Rows) error {
		var c cursor
		err := rows.Scan(&c.id, &c.at)
		places = append(places, c)
		return err
	}, `SELECT s.link_id, s.created_at FROM saves s JOIN links l ON l.id = s.link_id
	    WHERE l.space_id = $1 AND s.user_id = $2
	      AND ($3::timestamptz IS NULL OR (s.created_at, s.link_id) < ($3, $4::uuid))
	    ORDER BY s.created_at DESC, s.link_id DESC LIMIT $5`, spaceID, userID, afterAt, afterID, limit)
	return places, err
}

// inOrder returns the links in the order of ids. One deleted meanwhile is
// left out.
func (r repository) inOrder(ctx context.Context, spaceID, userID string, ids []string) ([]Link, error) {
	return r.query(ctx, userID,
		`SELECT `+linkColumns+` FROM links l WHERE l.space_id = $1 AND l.id = ANY($3::uuid[])
		 ORDER BY array_position($3::uuid[], l.id)`, spaceID, userID, ids)
}

func (h *handler) save(w http.ResponseWriter, r *http.Request) {
	h.withLink(w, r, "save link", h.svc.Save)
}
func (h *handler) unsave(w http.ResponseWriter, r *http.Request) {
	h.withLink(w, r, "unsave link", h.svc.Unsave)
}

func (h *handler) listSaved(w http.ResponseWriter, r *http.Request) {
	spaceID, userID, _ := ids(r)
	page, err := h.svc.Saved(r.Context(), spaceID, userID, r.URL.Query().Get("cursor"))
	h.answer(w, "list saved links", http.StatusOK, page, err)
}

func (h *handler) listTags(w http.ResponseWriter, r *http.Request) {
	spaceID, _, _ := ids(r)
	tags, err := h.svc.Tags(r.Context(), spaceID)
	h.answer(w, "list tags", http.StatusOK, map[string]any{"tags": tags}, err)
}

func (h *handler) addTag(w http.ResponseWriter, r *http.Request) {
	name, ok := h.tagName(w, r)
	if !ok {
		return
	}
	h.withLink(w, r, "add tag", func(ctx context.Context, spaceID, userID, linkID string) (Link, error) {
		return h.svc.AddTag(ctx, spaceID, userID, linkID, name)
	})
}

func (h *handler) removeTag(w http.ResponseWriter, r *http.Request) {
	h.withTag(w, r, "remove tag", func(tagID string) {
		h.withLink(w, r, "remove tag", func(ctx context.Context, spaceID, userID, linkID string) (Link, error) {
			return h.svc.RemoveTag(ctx, spaceID, userID, linkID, tagID)
		})
	})
}

func (h *handler) renameTag(w http.ResponseWriter, r *http.Request) {
	name, ok := h.tagName(w, r)
	if !ok {
		return
	}
	h.withTag(w, r, "rename tag", func(tagID string) {
		h.done(w, r, "rename tag", func(ctx context.Context, spaceID, _, _ string) error {
			return h.svc.RenameTag(ctx, spaceID, tagID, name)
		})
	})
}

func (h *handler) deleteTag(w http.ResponseWriter, r *http.Request) {
	h.withTag(w, r, "delete tag", func(tagID string) {
		h.done(w, r, "delete tag", func(ctx context.Context, spaceID, _, _ string) error {
			return h.svc.DeleteTag(ctx, spaceID, tagID)
		})
	})
}

func (h *handler) tagName(w http.ResponseWriter, r *http.Request) (string, bool) {
	var req struct {
		Name string `json:"name"`
	}
	if !decode(w, r, &req) {
		h.fail(w, "read tag name", ErrBadInput)
		return "", false
	}
	return req.Name, true
}

func (h *handler) withTag(w http.ResponseWriter, r *http.Request, doing string, do func(tagID string)) {
	tagID := chi.URLParam(r, "tagID")
	if !spaces.IsID(tagID) {
		h.fail(w, doing, ErrNotFound)
		return
	}
	do(tagID)
}
