package user

import (
    "context"
    "database/sql"
    "errors"
    "time"

    "threadlink/api/internal/db"
)

type User struct {
    ID        string
    GoogleSub string
    Email     string
    Name      string
    CreatedAt time.Time
}


var ErrNotFound = errors.New("user not found")

type Repository struct {
    db db.Querier
}

func NewRepository(q db.Querier) *Repository {
    return &Repository{db: q}
}

func (r *Repository) Create(ctx context.Context, googleSub, email, name string) (*User, error) {
    var u User
    err := r.db.QueryRowContext(ctx,
          `INSERT INTO users (google_sub, email, name) VALUES ($1, $2, $3)
           RETURNING id, google_sub, email, name, created_at`,
          googleSub, email, name,
    ).Scan(&u.ID, &u.GoogleSub, &u.Email, &u.Name, &u.CreatedAt)
    if err != nil {
          return nil, err
    }
    return &u, nil
}

func (r *Repository) FindByGoogleSub(ctx context.Context, googleSub string) (*User, error) {
    var u User
    err := r.db.QueryRowContext(ctx,
          `SELECT id, google_sub, email, name, created_at FROM users WHERE google_sub = $1`,
          googleSub,
    ).Scan(&u.ID, &u.GoogleSub, &u.Email, &u.Name, &u.CreatedAt)
    if errors.Is(err, sql.ErrNoRows) {
          return nil, ErrNotFound
    }
    if err != nil {
          return nil, err
    }
    return &u, nil
}