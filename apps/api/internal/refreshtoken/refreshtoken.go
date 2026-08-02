package refreshtoken

import (
    "context"
    "database/sql"
    "errors"
    "time"

    "threadlink/api/internal/db"
)

type RefreshToken struct {
    ID        string
    UserID    string
    TokenHash string
    ExpiresAt time.Time
    RevokedAt sql.NullTime
    CreatedAt time.Time
}

var ErrNotFound = errors.New("refresh token not found")

type Repository struct {
    db db.Querier
}

func NewRepository(q db.Querier) *Repository {
    return &Repository{db: q}
}

func (r *Repository) Create(ctx context.Context, userID, tokenHash string, expiresAt time.Time) error {
    _, err := r.db.ExecContext(ctx,
          `INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
          userID, tokenHash, expiresAt,
    )
    return err
}

func (r *Repository) FindValidByHash(ctx context.Context, tokenHash string) (*RefreshToken, error) {
    var rt RefreshToken
    err := r.db.QueryRowContext(ctx,
          `SELECT id, user_id, token_hash, expires_at, revoked_at, created_at
           FROM refresh_tokens
           WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
          tokenHash,
    ).Scan(&rt.ID, &rt.UserID, &rt.TokenHash, &rt.ExpiresAt, &rt.RevokedAt, &rt.CreatedAt)
    if errors.Is(err, sql.ErrNoRows) {
          return nil, ErrNotFound
    }
    if err != nil {
          return nil, err
    }
    return &rt, nil
}

func (r *Repository) Revoke(ctx context.Context, tokenHash string) error {
    _, err := r.db.ExecContext(ctx,
          `UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL`,
          tokenHash,
    )
    return err
}
