package previews

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"threadlink/api/internal/db"
)

type repository struct {
	db db.Querier
}

func hash(address string) []byte {
	sum := sha256.Sum256([]byte(address))
	return sum[:]
}

// get returns a kept preview that is younger than maxAge.
func (r repository) get(ctx context.Context, address string, maxAge time.Duration) (f Found, ok bool, err error) {
	err = r.db.QueryRowContext(ctx,
		`SELECT title, thumbnail_url, type FROM link_previews WHERE url_hash = $1 AND fetched_at > $2`,
		hash(address), time.Now().Add(-maxAge)).Scan(&f.Title, &f.ThumbnailURL, &f.Type)
	if errors.Is(err, sql.ErrNoRows) {
		return Found{}, false, nil
	}
	if err != nil {
		return Found{}, false, fmt.Errorf("read preview: %w", err)
	}
	return f, true, nil
}

func (r repository) personExists(ctx context.Context, userID string) (exists bool, err error) {
	if err := r.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE id = $1)`, userID).Scan(&exists); err != nil {
		return false, fmt.Errorf("look for person: %w", err)
	}
	return exists, nil
}

func (r repository) dropOld(ctx context.Context, maxAge time.Duration) error {
	if _, err := r.db.ExecContext(ctx, `DELETE FROM link_previews WHERE fetched_at <= $1`, time.Now().Add(-maxAge)); err != nil {
		return fmt.Errorf("drop old previews: %w", err)
	}
	return nil
}

// put keeps a preview.
func (r repository) put(ctx context.Context, address string, f Found) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO link_previews (url_hash, title, thumbnail_url, type) VALUES ($1, $2, $3, $4)
		 ON CONFLICT (url_hash) DO UPDATE
		 SET title = EXCLUDED.title, thumbnail_url = EXCLUDED.thumbnail_url, type = EXCLUDED.type, fetched_at = now()`,
		hash(address), f.Title, f.ThumbnailURL, f.Type)
	if err != nil {
		return fmt.Errorf("keep preview: %w", err)
	}
	return nil
}
