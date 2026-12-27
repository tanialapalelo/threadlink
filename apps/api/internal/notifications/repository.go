package notifications

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"threadlink/api/internal/auth"
	"threadlink/api/internal/db"
)

// repository holds the SQL for settings and devices.
type repository struct {
	db db.Querier
}

func (r repository) settings(ctx context.Context, userID string) (Settings, error) {
	var s Settings
	err := r.db.QueryRowContext(ctx,
		`SELECT COALESCE(n.links, true), COALESCE(n.notes, true), COALESCE(n.quiet, false),
		        to_char(COALESCE(n.quiet_from, '22:00'), 'HH24:MI'), to_char(COALESCE(n.quiet_until, '07:00'), 'HH24:MI'),
		        COALESCE(n.timezone, 'UTC')
		 FROM users u LEFT JOIN notification_settings n ON n.user_id = u.id WHERE u.id = $1`, userID).
		Scan(&s.Links, &s.Notes, &s.Quiet, &s.QuietFrom, &s.QuietUntil, &s.Timezone)
	if errors.Is(err, sql.ErrNoRows) {
		return Settings{}, ErrNoUser
	}
	if err != nil {
		return Settings{}, fmt.Errorf("read notification settings: %w", err)
	}
	return s, nil
}

// putSettings does nothing for a person who no longer exists.
func (r repository) putSettings(ctx context.Context, userID string, s Settings) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO notification_settings (user_id, links, notes, quiet, quiet_from, quiet_until, timezone)
		 SELECT id, $2, $3, $4, $5::text::time, $6::text::time, $7 FROM users WHERE id = $1
		 ON CONFLICT (user_id) DO UPDATE SET links = EXCLUDED.links, notes = EXCLUDED.notes, quiet = EXCLUDED.quiet,
		     quiet_from = EXCLUDED.quiet_from, quiet_until = EXCLUDED.quiet_until, timezone = EXCLUDED.timezone`,
		userID, s.Links, s.Notes, s.Quiet, s.QuietFrom, s.QuietUntil, s.Timezone)
	if err != nil {
		return fmt.Errorf("store notification settings: %w", err)
	}
	return nil
}

// addDevice also takes the address over from whoever used the browser before.
func (r repository) addDevice(ctx context.Context, userID string, d device, serverKey string, limit int) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, server_key)
		 SELECT id, $2, $3, $4, $5 FROM users WHERE id = $1
		 ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
		     server_key = EXCLUDED.server_key, confirmed_at = now()`,
		userID, d.endpoint, d.p256dh, d.auth, serverKey)
	if err != nil {
		return fmt.Errorf("add device: %w", err)
	}
	_, err = r.db.ExecContext(ctx,
		`DELETE FROM push_subscriptions WHERE id IN (
		     SELECT id FROM push_subscriptions WHERE user_id = $1 ORDER BY confirmed_at DESC, id OFFSET $2)`, userID, limit)
	if err != nil {
		return fmt.Errorf("drop oldest device: %w", err)
	}
	return nil
}

func (r repository) removeDevice(ctx context.Context, userID, endpoint string) error {
	_, err := r.db.ExecContext(ctx, `DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2`, userID, endpoint)
	if err != nil {
		return fmt.Errorf("remove device: %w", err)
	}
	return nil
}

// devices leaves out the ones that no session can be behind anymore.
func (r repository) devices(ctx context.Context, userID, serverKey string) ([]device, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT endpoint, p256dh, auth FROM push_subscriptions
		 WHERE user_id = $1 AND server_key = $2 AND confirmed_at > $3`, userID, serverKey, time.Now().Add(-auth.SessionTTL))
	if err != nil {
		return nil, fmt.Errorf("read devices: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var devices []device
	for rows.Next() {
		var d device
		if err := rows.Scan(&d.endpoint, &d.p256dh, &d.auth); err != nil {
			return nil, fmt.Errorf("read device: %w", err)
		}
		devices = append(devices, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read devices: %w", err)
	}
	return devices, nil
}

// happened is an event that still holds: who did it is in the space, and the
// link and note are there. Who joined after it is not told. $1 to $4 are the
// link, space, actor and note.
const happened = `
	FROM links l
	JOIN spaces s ON s.id = l.space_id
	JOIN space_members me ON me.space_id = s.id AND me.user_id = $3 AND me.left_at IS NULL
	JOIN users actor ON actor.id = me.user_id
	JOIN space_members other ON other.space_id = s.id AND other.user_id <> $3 AND other.left_at IS NULL
	WHERE l.id = $1 AND l.space_id = $2
	  AND CASE WHEN $4::uuid IS NULL THEN other.joined_at <= l.created_at
	      ELSE EXISTS (SELECT 1 FROM notes n WHERE n.id = $4 AND n.link_id = l.id AND n.author_id = $3
	                   AND other.joined_at <= n.created_at) END`

func (e Event) args() []any {
	var note any
	if e.NoteID != "" {
		note = e.NoteID
	}
	return []any{e.LinkID, e.SpaceID, e.ActorID, note}
}

// audience returns who should hear about an event. For a link, and for a note
// of the person who sent it, that is everyone else. For any other note it is
// who sent the link and who wrote on it.
func (r repository) audience(ctx context.Context, e Event) ([]string, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT other.user_id `+happened+`
	  AND ($4::uuid IS NULL OR l.sender_id = $3 OR other.user_id = l.sender_id
	       OR EXISTS (SELECT 1 FROM notes n WHERE n.link_id = l.id AND n.author_id = other.user_id))
	ORDER BY other.slot`, e.args()...)
	if err != nil {
		return nil, fmt.Errorf("find who to notify: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var people []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("find who to notify: %w", err)
		}
		people = append(people, id)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("find who to notify: %w", err)
	}
	return people, nil
}

// recipient is what the message to e.ToID needs. It is sql.ErrNoRows when the
// event no longer holds, or they have left.
func (r repository) recipient(ctx context.Context, e Event) (recipient, error) {
	var to recipient
	err := r.db.QueryRowContext(ctx,
		`SELECT actor.name, COALESCE(s.name, ''), COALESCE(NULLIF(l.title, ''), l.domain) `+happened+` AND other.user_id = $5`,
		append(e.args(), e.ToID)...).Scan(&to.actorName, &to.spaceName, &to.title)
	if err != nil {
		return recipient{}, fmt.Errorf("find who to notify: %w", err)
	}
	return to, nil
}
