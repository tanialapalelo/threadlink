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

// repository holds the SQL for links and what is on them. Every query that
// gives a person links goes through their membership, so a link of a space they
// are not in is never found.
type repository struct {
	db db.Querier
}

// from is where a person $2 finds links.
const from = ` FROM links l JOIN space_members m ON m.space_id = l.space_id AND m.user_id = $2 AND m.left_at IS NULL `

// Which spaces to look in: one, or, with a nil $1, all of the person's.
const (
	inSpace    = `l.space_id = $1`
	everywhere = `$1::uuid IS NULL`
)

// Unseen for person $2: sent by somebody else since they joined, and not
// opened yet.
const unseen = `(l.sender_id <> $2 AND l.created_at > m.joined_at
	AND NOT EXISTS (SELECT 1 FROM link_views v WHERE v.link_id = l.id AND v.user_id = $2))`

// matches is a Filter as SQL. The words are LIKE patterns, and each of them has
// to be somewhere.
const matches = `
	    (NOT $3::boolean OR ` + unseen + `)
	AND ($4::uuid IS NULL OR l.sender_id = $4)
	AND ($5::text = '' OR l.type = $5)
	AND ($6::uuid IS NULL OR EXISTS (SELECT 1 FROM link_tags lt WHERE lt.link_id = l.id AND lt.tag_id = $6))
	AND NOT EXISTS (
	    SELECT 1 FROM unnest($7::text[]) word
	    WHERE NOT (l.title ILIKE word OR l.domain ILIKE word
	               OR EXISTS (SELECT 1 FROM notes n WHERE n.link_id = l.id AND n.text ILIKE word)
	               OR EXISTS (SELECT 1 FROM link_tags lt JOIN tags t ON t.id = lt.tag_id
	                          WHERE lt.link_id = l.id AND t.name ILIKE word)))`

// where picks the scope for a space ID, which is empty for all spaces.
func where(spaceID string) string {
	if spaceID == "" {
		return everywhere
	}
	return inSpace
}

// orNull keeps an empty ID out of the database.
func orNull(id string) any {
	if id == "" {
		return nil
	}
	return id
}

func filterArgs(spaceID, userID string, f Filter) []any {
	return []any{orNull(spaceID), userID, f.Unseen, orNull(f.From), f.Type, orNull(f.TagID), f.patterns()}
}

// patterns are the words of a search for ILIKE.
func (f Filter) patterns() []string {
	words := strings.Fields(f.Search)
	for i, w := range words {
		words[i] = "%" + strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(w) + "%"
	}
	return words
}

const linkColumns = `l.id, l.space_id, l.url, l.title, l.thumbnail_url, l.domain, l.type, l.preview_pending, l.created_at,
	l.sender_id, (SELECT name FROM users WHERE id = l.sender_id), l.sender_id = $2, ` + unseen + `,
	EXISTS (SELECT 1 FROM saves s WHERE s.link_id = l.id AND s.user_id = $2)`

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
	return r.query(ctx, userID, f.patterns(),
		`SELECT `+linkColumns+from+`WHERE `+where(spaceID)+` AND `+matches+`
		   AND ($8::timestamptz IS NULL OR (l.created_at, l.id) < ($8, $9::uuid))
		 ORDER BY l.created_at DESC, l.id DESC LIMIT $10`,
		append(filterArgs(spaceID, userID, f), afterAt, afterID, limit)...)
}

func (r repository) count(ctx context.Context, spaceID, userID string, f Filter) (int, error) {
	var n int
	err := r.db.QueryRowContext(ctx, `SELECT count(*)`+from+`WHERE `+where(spaceID)+` AND `+matches,
		filterArgs(spaceID, userID, f)...).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("count links: %w", err)
	}
	return n, nil
}

// get returns a link with every note on it, and who has opened it.
func (r repository) get(ctx context.Context, spaceID, userID, linkID string) (Link, error) {
	links, err := r.query(ctx, userID, nil,
		`SELECT `+linkColumns+from+`WHERE `+inSpace+` AND l.id = $3`, spaceID, userID, linkID)
	if err != nil {
		return Link{}, err
	}
	if len(links) == 0 {
		return Link{}, ErrNotFound
	}
	l := links[0]
	l.Notes, l.SeenBy = []Note{}, []Author{}
	err = r.each(ctx, "read notes", func(rows *sql.Rows) error {
		var n Note
		err := rows.Scan(&n.ID, &n.Author.ID, &n.Author.Name, &n.Mine, &n.Text, &n.CreatedAt)
		l.Notes = append(l.Notes, n)
		return err
	}, `SELECT n.id, u.id, u.name, u.id = $2, n.text, n.created_at FROM notes n JOIN users u ON u.id = n.author_id
	    WHERE n.link_id = $1 ORDER BY n.created_at, n.id`, linkID, userID)
	if err != nil {
		return Link{}, err
	}
	err = r.each(ctx, "read who has seen it", func(rows *sql.Rows) error {
		var a Author
		err := rows.Scan(&a.ID, &a.Name)
		l.SeenBy = append(l.SeenBy, a)
		return err
	}, `SELECT u.id, u.name FROM link_views v JOIN links l ON l.id = v.link_id
	    JOIN space_members m ON m.space_id = l.space_id AND m.user_id = v.user_id AND m.left_at IS NULL
	    JOIN users u ON u.id = v.user_id
	    WHERE v.link_id = $1 AND v.user_id <> l.sender_id ORDER BY v.seen_at, u.id`, linkID)
	return l, err
}

// query reads links, then their tags, and one note each: the first that has one
// of the words, or else the first.
func (r repository) query(ctx context.Context, userID string, words []string, query string, args ...any) ([]Link, error) {
	links := []Link{}
	err := r.each(ctx, "read links", func(rows *sql.Rows) error {
		l := Link{Notes: []Note{}, Tags: []Tag{}}
		err := rows.Scan(&l.ID, &l.SpaceID, &l.URL, &l.Title, &l.ThumbnailURL, &l.Domain, &l.Type, &l.PreviewPending, &l.CreatedAt,
			&l.Sender.ID, &l.Sender.Name, &l.Mine, &l.Unseen, &l.Saved)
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
	if words == nil {
		words = []string{}
	}
	err = r.each(ctx, "read notes", func(rows *sql.Rows) error {
		var id string
		var n Note
		var count int
		if err := rows.Scan(&id, &n.ID, &n.Author.ID, &n.Author.Name, &n.Mine, &n.Text, &n.CreatedAt, &count); err != nil {
			return err
		}
		byID[id].Notes, byID[id].NoteCount = append(byID[id].Notes, n), count
		return nil
	}, `SELECT DISTINCT ON (n.link_id) n.link_id, n.id, u.id, u.name, u.id = $2, n.text, n.created_at,
	           count(*) OVER (PARTITION BY n.link_id)
	    FROM notes n JOIN users u ON u.id = n.author_id
	    WHERE n.link_id = ANY($1::uuid[])
	    ORDER BY n.link_id, (n.text ILIKE ANY($3::text[])) DESC, n.created_at, n.id`, ids, userID, words)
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

// recentNotes returns the last notes in a space.
func (r repository) recentNotes(ctx context.Context, spaceID, userID string, limit int) ([]RecentNote, error) {
	notes := []RecentNote{}
	err := r.each(ctx, "read recent notes", func(rows *sql.Rows) error {
		var n RecentNote
		err := rows.Scan(&n.ID, &n.Author.ID, &n.Author.Name, &n.Mine, &n.Text, &n.CreatedAt,
			&n.Link.ID, &n.Link.Title, &n.Link.Domain, &n.Link.Type, &n.Link.ThumbnailURL)
		notes = append(notes, n)
		return err
	}, `SELECT n.id, u.id, u.name, u.id = $2, n.text, n.created_at, l.id, l.title, l.domain, l.type, l.thumbnail_url
	    FROM notes n JOIN links l ON l.id = n.link_id JOIN users u ON u.id = n.author_id
	    WHERE l.space_id = $1 ORDER BY n.created_at DESC, n.id DESC LIMIT $3`, spaceID, userID, limit)
	return notes, err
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

// delete removes a link that the person sent, or any link for the owner.
func (r repository) delete(ctx context.Context, spaceID, userID, linkID string, owner bool) error {
	n, err := r.exec(ctx, "delete link",
		`DELETE FROM links WHERE id = $1 AND space_id = $2 AND (sender_id = $3 OR $4)`, linkID, spaceID, userID, owner)
	if err == nil && n == 0 {
		return ErrNotFound
	}
	return err
}

// see needs the link to be in a space of the person.
func (r repository) see(ctx context.Context, userID, linkID string) error {
	_, err := r.exec(ctx, "mark link seen",
		`INSERT INTO link_views (link_id, user_id)
		 SELECT id, $2 FROM links WHERE id = $1 ON CONFLICT DO NOTHING`, linkID, userID)
	return err
}

// addNote reports false when a note with this ID is there already. An empty ID
// lets the database choose.
func (r repository) addNote(ctx context.Context, linkID, userID, noteID, text string) (bool, error) {
	// clock_timestamp: notes that waited for each other keep their order.
	n, err := r.exec(ctx, "add note",
		`INSERT INTO notes (id, link_id, author_id, text, created_at)
		 VALUES (COALESCE($1::uuid, gen_random_uuid()), $2, $3, $4, clock_timestamp()) ON CONFLICT (id) DO NOTHING`,
		orNull(noteID), linkID, userID, text)
	return n == 1, err
}

func (r repository) countNotes(ctx context.Context, linkID string) (int, error) {
	var n int
	if err := r.db.QueryRowContext(ctx, `SELECT count(*) FROM notes WHERE link_id = $1`, linkID).Scan(&n); err != nil {
		return 0, fmt.Errorf("count notes: %w", err)
	}
	return n, nil
}

func (r repository) editNote(ctx context.Context, linkID, userID, noteID, text string) error {
	n, err := r.exec(ctx, "edit note",
		`UPDATE notes SET text = $4 WHERE id = $1 AND link_id = $2 AND author_id = $3`, noteID, linkID, userID, text)
	if err == nil && n == 0 {
		return ErrNotFound
	}
	return err
}

// deleteNote removes a note that the person wrote, or any note for the owner.
func (r repository) deleteNote(ctx context.Context, linkID, userID, noteID string, owner bool) error {
	n, err := r.exec(ctx, "delete note",
		`DELETE FROM notes WHERE id = $1 AND link_id = $2 AND (author_id = $3 OR $4)`, noteID, linkID, userID, owner)
	if err == nil && n == 0 {
		return ErrNotFound
	}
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
