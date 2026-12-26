package links

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"threadlink/api/internal/db"
	"threadlink/api/internal/previews"
)

type touchFunc func(ctx context.Context, q db.Querier, spaceID string) error

// repository holds the SQL for links and what is on them. Every query about a
// link also names the space, so a link of another space is never found.
type repository struct {
	db db.Querier
}

// Unseen for person $2: sent to them, and not opened yet.
const unseen = `(l.sender_id <> $2 AND NOT EXISTS (SELECT 1 FROM link_views v WHERE v.link_id = l.id AND v.user_id = $2))`

// matches is a Filter as SQL. The words are LIKE patterns, and each of them has
// to be somewhere.
const matches = `
	    (NOT $3::boolean OR ` + unseen + `)
	AND ($4::text = '' OR ($4 = 'me') = (l.sender_id = $2))
	AND ($5::text = '' OR l.type = $5)
	AND ($6::uuid IS NULL OR EXISTS (SELECT 1 FROM link_tags lt WHERE lt.link_id = l.id AND lt.tag_id = $6))
	AND NOT EXISTS (
	    SELECT 1 FROM unnest($7::text[]) word
	    WHERE NOT (l.title ILIKE word OR l.domain ILIKE word
	               OR EXISTS (SELECT 1 FROM notes n WHERE n.link_id = l.id AND n.text ILIKE word)))`

func filterArgs(spaceID, userID string, f Filter) []any {
	var tagID any
	if f.TagID != "" {
		tagID = f.TagID
	}
	words := strings.Fields(f.Search)
	for i, w := range words {
		words[i] = "%" + strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(w) + "%"
	}
	return []any{spaceID, userID, f.Unseen, f.From, f.Type, tagID, words}
}

const linkColumns = `l.id, l.url, l.title, l.thumbnail_url, l.domain, l.type, l.preview_pending, l.sender_id = $2, ` + unseen + `, l.created_at,
	EXISTS (SELECT 1 FROM saves s WHERE s.link_id = l.id AND s.user_id = $2),
	EXISTS (SELECT 1 FROM saves s WHERE s.link_id = l.id AND s.user_id <> $2)`

func (r repository) changedAt(ctx context.Context, spaceID string) (time.Time, error) {
	var at time.Time
	err := r.db.QueryRowContext(ctx, `SELECT changed_at FROM spaces WHERE id = $1`, spaceID).Scan(&at)
	if errors.Is(err, sql.ErrNoRows) {
		return time.Time{}, ErrNotFound // the last person left just now
	}
	if err != nil {
		return time.Time{}, fmt.Errorf("read when the space changed: %w", err)
	}
	return at, nil
}

func (r repository) list(ctx context.Context, spaceID, userID string, f Filter, after *cursor, limit int) ([]Link, error) {
	var afterAt, afterID any
	if after != nil {
		afterAt, afterID = after.at, after.id
	}
	return r.query(ctx, userID,
		`SELECT `+linkColumns+` FROM links l
		 WHERE l.space_id = $1 AND `+matches+`
		   AND ($8::timestamptz IS NULL OR (l.created_at, l.id) < ($8, $9::uuid))
		 ORDER BY l.created_at DESC, l.id DESC LIMIT $10`,
		append(filterArgs(spaceID, userID, f), afterAt, afterID, limit)...)
}

func (r repository) count(ctx context.Context, spaceID, userID string, f Filter) (int, error) {
	var n int
	err := r.db.QueryRowContext(ctx, `SELECT count(*) FROM links l WHERE l.space_id = $1 AND `+matches,
		filterArgs(spaceID, userID, f)...).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("count links: %w", err)
	}
	return n, nil
}

func (r repository) get(ctx context.Context, spaceID, userID, linkID string) (Link, error) {
	links, err := r.query(ctx, userID,
		`SELECT `+linkColumns+` FROM links l WHERE l.space_id = $1 AND l.id = $3`, spaceID, userID, linkID)
	if err != nil {
		return Link{}, err
	}
	if len(links) == 0 {
		return Link{}, ErrNotFound
	}
	return links[0], nil
}

// query reads links, then what is on them.
func (r repository) query(ctx context.Context, userID, query string, args ...any) ([]Link, error) {
	links := []Link{}
	err := r.each(ctx, "read links", func(rows *sql.Rows) error {
		l := Link{Notes: []Note{}, Tags: []Tag{}}
		err := rows.Scan(&l.ID, &l.URL, &l.Title, &l.ThumbnailURL, &l.Domain, &l.Type, &l.PreviewPending, &l.Mine, &l.Unseen, &l.CreatedAt,
			&l.Saved, &l.SavedByOther)
		links = append(links, l)
		return err
	}, query, args...)
	if err != nil || len(links) == 0 {
		return links, err
	}

	ids := make([]string, len(links))
	byID := map[string]*Link{}
	for i := range links {
		ids[i] = links[i].ID
		byID[links[i].ID] = &links[i]
	}
	err = r.each(ctx, "read notes", func(rows *sql.Rows) error {
		var id string
		var n Note
		if err := rows.Scan(&id, &n.Mine, &n.Text); err != nil {
			return err
		}
		byID[id].Notes = append(byID[id].Notes, n)
		return nil
	}, `SELECT n.link_id, n.author_id = $2, n.text FROM notes n JOIN links l ON l.id = n.link_id
	    WHERE n.link_id = ANY($1::uuid[]) ORDER BY n.author_id = l.sender_id DESC`, ids, userID)
	if err != nil {
		return nil, err
	}
	err = r.each(ctx, "read tags", func(rows *sql.Rows) error {
		var id string
		var t Tag
		if err := rows.Scan(&id, &t.ID, &t.Name); err != nil {
			return err
		}
		byID[id].Tags = append(byID[id].Tags, t)
		return nil
	}, `SELECT lt.link_id, t.id, t.name FROM link_tags lt JOIN tags t ON t.id = lt.tag_id
	    WHERE lt.link_id = ANY($1::uuid[]) ORDER BY lower(t.name)`, ids)
	return links, err
}

// each calls scan for every row.
func (r repository) each(ctx context.Context, doing string, scan func(*sql.Rows) error, query string, args ...any) error {
	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return fmt.Errorf("%s: %w", doing, err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		if err := scan(rows); err != nil {
			return fmt.Errorf("%s: %w", doing, err)
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("%s: %w", doing, err)
	}
	return nil
}

// insert reports false when a link with this ID is there already.
func (r repository) insert(ctx context.Context, spaceID, userID, id string, p previews.Preview, pending bool) (bool, error) {
	n, err := r.exec(ctx, "add link",
		`INSERT INTO links (id, space_id, sender_id, url, title, thumbnail_url, domain, type, preview_pending)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (id) DO NOTHING`,
		id, spaceID, userID, p.URL, p.Title, p.ThumbnailURL, p.Domain, p.Type, pending)
	return n == 1, err
}

func (r repository) delete(ctx context.Context, spaceID, userID, linkID string) error {
	n, err := r.exec(ctx, "delete link",
		`DELETE FROM links WHERE id = $1 AND space_id = $2 AND sender_id = $3`, linkID, spaceID, userID)
	if err == nil && n == 0 {
		return ErrNotFound
	}
	return err
}

func (r repository) see(ctx context.Context, spaceID, userID, linkID string) error {
	_, err := r.exec(ctx, "mark link seen",
		`INSERT INTO link_views (link_id, user_id)
		 SELECT id, $3 FROM links WHERE id = $1 AND space_id = $2 ON CONFLICT DO NOTHING`, linkID, spaceID, userID)
	return err
}

// putNote reports whether this is the person's first note on the link.
func (r repository) putNote(ctx context.Context, linkID, userID, text string) (first bool, err error) {
	// xmax is 0 only in a row that is new.
	err = r.db.QueryRowContext(ctx,
		`INSERT INTO notes (link_id, author_id, text) VALUES ($1, $2, $3)
		 ON CONFLICT (link_id, author_id) DO UPDATE SET text = EXCLUDED.text RETURNING xmax = 0`,
		linkID, userID, text).Scan(&first)
	if err != nil {
		return false, fmt.Errorf("write note: %w", err)
	}
	return first, nil
}

func (r repository) deleteNote(ctx context.Context, linkID, userID string) error {
	_, err := r.exec(ctx, "delete note", `DELETE FROM notes WHERE link_id = $1 AND author_id = $2`, linkID, userID)
	return err
}

func (r repository) address(ctx context.Context, spaceID, linkID string) (string, error) {
	var address string
	err := r.db.QueryRowContext(ctx, `SELECT url FROM links WHERE id = $1 AND space_id = $2`, linkID, spaceID).Scan(&address)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("read address: %w", err)
	}
	return address, nil
}

// setPreview reports false when the link the preview was fetched for is gone.
// Its ID can be in use again, so the address has to match too.
func (r repository) setPreview(ctx context.Context, spaceID, linkID, address string, p previews.Preview) (bool, error) {
	n, err := r.exec(ctx, "store preview",
		`UPDATE links SET title = $4, thumbnail_url = $5, type = $6, preview_pending = false
		 WHERE id = $1 AND space_id = $2 AND url = $3 AND preview_pending`,
		linkID, spaceID, address, p.Title, p.ThumbnailURL, p.Type)
	return n == 1, err
}

func (r repository) exec(ctx context.Context, doing, query string, args ...any) (int64, error) {
	res, err := r.db.ExecContext(ctx, query, args...)
	if err != nil {
		return 0, fmt.Errorf("%s: %w", doing, err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return 0, fmt.Errorf("%s: %w", doing, err)
	}
	return n, nil
}
