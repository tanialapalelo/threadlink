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

// recipient is the other person, if both are still in the open space and the
// link and note are still there. Otherwise sql.ErrNoRows.
func (r repository) recipient(ctx context.Context, e Event) (recipient, error) {
	var to recipient
	err := r.db.QueryRowContext(ctx,
		`SELECT other.user_id, actor.name, COALESCE(NULLIF(l.title, ''), l.domain)
		 FROM links l
		 JOIN spaces s ON s.id = l.space_id AND s.closed_at IS NULL
		 JOIN space_members me ON me.space_id = s.id AND me.user_id = $3 AND me.left_at IS NULL
		 JOIN users actor ON actor.id = me.user_id
		 JOIN space_members other ON other.space_id = s.id AND other.user_id <> $3 AND other.left_at IS NULL
		 WHERE l.id = $1 AND l.space_id = $2
		   AND (NOT $4 OR EXISTS (SELECT 1 FROM notes n WHERE n.link_id = l.id AND n.author_id = $3))`,
		e.LinkID, e.SpaceID, e.ActorID, e.About == NewNote).Scan(&to.userID, &to.actorName, &to.title)
	if err != nil {
		return recipient{}, fmt.Errorf("find who to notify: %w", err)
	}
	return to, nil
}
