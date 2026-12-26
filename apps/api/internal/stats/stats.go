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
	People, Spaces, Pairs int
	// ActiveSpaces had a link or a note in the last 7 days.
	ActiveSpaces int
	// ReturningPairs are pairs where both people sent something in each of
	// the last two weeks.
	ReturningPairs int
	Links, Notes   int
	LinksThisWeek  int
}

// Read counts everything.
func Read(ctx context.Context, conn *sql.DB) (Stats, error) {
	var s Stats
	err := conn.QueryRowContext(ctx, `
		WITH pairs AS (
		    SELECT space_id FROM space_members JOIN spaces ON spaces.id = space_id
		    WHERE left_at IS NULL AND closed_at IS NULL GROUP BY space_id HAVING count(*) = 2
		), did AS (
		    SELECT space_id, sender_id AS person, created_at FROM links
		    UNION ALL
		    SELECT l.space_id, n.author_id, n.created_at FROM notes n JOIN links l ON l.id = n.link_id
		), returning_pairs AS (
		    SELECT space_id FROM did JOIN pairs USING (space_id)
		    WHERE created_at > now() - interval '14 days'
		    GROUP BY space_id
		    HAVING count(DISTINCT person) FILTER (WHERE created_at > now() - interval '7 days') = 2
		       AND count(DISTINCT person) FILTER (WHERE created_at <= now() - interval '7 days') = 2
		)
		SELECT (SELECT count(*) FROM users),
		       (SELECT count(*) FROM spaces WHERE closed_at IS NULL),
		       (SELECT count(*) FROM pairs),
		       (SELECT count(DISTINCT space_id) FROM did WHERE created_at > now() - interval '7 days'),
		       (SELECT count(*) FROM returning_pairs),
		       (SELECT count(*) FROM links),
		       (SELECT count(*) FROM notes),
		       (SELECT count(*) FROM links WHERE created_at > now() - interval '7 days')`).
		Scan(&s.People, &s.Spaces, &s.Pairs, &s.ActiveSpaces, &s.ReturningPairs, &s.Links, &s.Notes, &s.LinksThisWeek)
	if err != nil {
		return Stats{}, fmt.Errorf("count: %w", err)
	}
	return s, nil
}

// Print writes the numbers for a person to read.
func (s Stats) Print(w io.Writer) error {
	_, err := fmt.Fprintf(w, `People                          %d
Open spaces                     %d
Spaces with two people          %d
Active spaces, last 7 days      %d
Returning pairs, last 14 days   %d
Links                           %d
Links per active space, 7 days  %.1f
Notes per link                  %.1f
`, s.People, s.Spaces, s.Pairs, s.ActiveSpaces, s.ReturningPairs, s.Links,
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
