 package db

  import (
        "context"
        "database/sql"

        _ "github.com/jackc/pgx/v5/stdlib"
  )

// Querier is satisfied by both *sql.DB and *sql.Tx, so repositories can run
// against a real connection in production and a rolled-back transaction in tests.
type Querier interface {
      QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
      ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

func Connect(dsn string) (*sql.DB, error) {
      db, err := sql.Open("pgx", dsn)
      if err != nil {
              return nil, err
      }
      if err := db.Ping(); err != nil {
              return nil, err
      }
      return db, nil
}
