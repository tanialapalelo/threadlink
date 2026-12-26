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

// put keeps a preview, and drops the ones that are too old.
func (r repository) put(ctx context.Context, address string, f Found, maxAge time.Duration) error {
	if _, err := r.db.ExecContext(ctx, `DELETE FROM link_previews WHERE fetched_at <= $1`, time.Now().Add(-maxAge)); err != nil {
		return fmt.Errorf("drop old previews: %w", err)
	}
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
