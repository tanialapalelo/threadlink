package auth

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"threadlink/api/internal/db"
)

// Repository holds the SQL for people and their refresh tokens.
type Repository struct {
	db db.Querier
}

// NewRepository works on a *sql.DB or a *sql.Tx.
func NewRepository(q db.Querier) *Repository {
	return &Repository{db: q}
}

// UpsertGoogleUser returns the ID of the person with this Google ID, and
// creates them first if needed.
func (r *Repository) UpsertGoogleUser(ctx context.Context, googleSub, email, name string) (string, error) {
	var id string
	// The no-op update makes RETURNING give the existing row too, and avoids
	// a race between two first sign-ins.
	err := r.db.QueryRowContext(ctx,
		`INSERT INTO users (google_sub, email, name) VALUES ($1, $2, $3)
		 ON CONFLICT (google_sub) DO UPDATE SET google_sub = EXCLUDED.google_sub
		 RETURNING id`,
		googleSub, email, name,
	).Scan(&id)
	if err != nil {
		return "", fmt.Errorf("upsert google user: %w", err)
	}
	return id, nil
}

// UpsertTestUser returns the ID of the test person with this name, and
// creates them first if needed. Test people have no email address.
func (r *Repository) UpsertTestUser(ctx context.Context, name string) (string, error) {
	var id string
	err := r.db.QueryRowContext(ctx,
		`INSERT INTO users (test_name, email, name) VALUES ($1, '', $1)
		 ON CONFLICT (test_name) DO UPDATE SET test_name = EXCLUDED.test_name
		 RETURNING id`,
		name,
	).Scan(&id)
	if err != nil {
		return "", fmt.Errorf("upsert test user: %w", err)
	}
	return id, nil
}

// CreateRefreshToken stores the hash of a new refresh token.
func (r *Repository) CreateRefreshToken(ctx context.Context, userID, tokenHash string, expiresAt time.Time) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
		userID, tokenHash, expiresAt,
	)
	if err != nil {
		return fmt.Errorf("create refresh token: %w", err)
	}
	return nil
}

// ExtendRefreshToken moves the expiry of a valid token and returns its user
// ID, or ErrNoSession.
func (r *Repository) ExtendRefreshToken(ctx context.Context, tokenHash string, expiresAt time.Time) (string, error) {
	var userID string
	err := r.db.QueryRowContext(ctx,
		`UPDATE refresh_tokens SET expires_at = $2
		 WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()
		 RETURNING user_id`,
		tokenHash, expiresAt,
	).Scan(&userID)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNoSession
	}
	if err != nil {
		return "", fmt.Errorf("extend refresh token: %w", err)
	}
	return userID, nil
}

// RevokeRefreshToken marks a token as revoked. An unknown token is no error.
func (r *Repository) RevokeRefreshToken(ctx context.Context, tokenHash string) error {
	_, err := r.db.ExecContext(ctx,
		`UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL`,
		tokenHash,
	)
	if err != nil {
		return fmt.Errorf("revoke refresh token: %w", err)
	}
	return nil
}
