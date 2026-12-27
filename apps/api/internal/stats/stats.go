// Package stats counts how ThreadLink is used, from its own database. It
// reads numbers only: no names, addresses or notes.
package stats

import (
	"context"
	"database/sql"
	"fmt"
	"io"
)

// Stats is the use of the last weeks.
type Stats struct {
	People, Spaces int
	// Shared spaces have at least two people.
	Shared int
	// ActiveSpaces had a link or a note in the last 7 days.
	ActiveSpaces int
	// Returning spaces had at least two people send something in each of the
	// last two weeks.
	Returning     int
	Links, Notes  int
	LinksThisWeek int
}

// Read counts everything.
func Read(ctx context.Context, conn *sql.DB) (Stats, error) {
	var s Stats
	err := conn.QueryRowContext(ctx, `
		WITH shared AS (
		    SELECT space_id FROM space_members WHERE left_at IS NULL GROUP BY space_id HAVING count(*) >= 2
		), did AS (
		    SELECT space_id, sender_id AS person, created_at FROM links
		    UNION ALL
		    SELECT l.space_id, n.author_id, n.created_at FROM notes n JOIN links l ON l.id = n.link_id
		), returning_spaces AS (
		    SELECT space_id FROM did JOIN shared USING (space_id)
		    WHERE created_at > now() - interval '14 days'
		    GROUP BY space_id
		    HAVING count(DISTINCT person) FILTER (WHERE created_at > now() - interval '7 days') >= 2
		       AND count(DISTINCT person) FILTER (WHERE created_at <= now() - interval '7 days') >= 2
		)
		SELECT (SELECT count(*) FROM users),
		       (SELECT count(*) FROM spaces),
		       (SELECT count(*) FROM shared),
		       (SELECT count(DISTINCT space_id) FROM did WHERE created_at > now() - interval '7 days'),
		       (SELECT count(*) FROM returning_spaces),
		       (SELECT count(*) FROM links),
		       (SELECT count(*) FROM notes),
		       (SELECT count(*) FROM links WHERE created_at > now() - interval '7 days')`).
		Scan(&s.People, &s.Spaces, &s.Shared, &s.ActiveSpaces, &s.Returning, &s.Links, &s.Notes, &s.LinksThisWeek)
	if err != nil {
		return Stats{}, fmt.Errorf("count: %w", err)
	}
	return s, nil
}

// Print writes the numbers for a person to read.
func (s Stats) Print(w io.Writer) error {
	_, err := fmt.Fprintf(w, `People                          %d
Spaces                          %d
Spaces with two people or more  %d
Active spaces, last 7 days      %d
Returning spaces, last 14 days  %d
Links                           %d
Links per active space, 7 days  %.1f
Notes per link                  %.1f
`, s.People, s.Spaces, s.Shared, s.ActiveSpaces, s.Returning, s.Links,
		per(s.LinksThisWeek, s.ActiveSpaces), per(s.Notes, s.Links))
	if err != nil {
		return fmt.Errorf("print: %w", err)
	}
	return nil
}

func per(n, of int) float64 {
	if of == 0 {
		return 0
	}
	return float64(n) / float64(of)
}
