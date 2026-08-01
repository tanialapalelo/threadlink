package testdb

import (
    "database/sql"
    "os"
    "testing"

    _ "github.com/jackc/pgx/v5/stdlib"
)

// BeginTx opens a connection to DATABASE_URL and returns a transaction that
// is always rolled back at the end of the test, so tests never leave data behind.
func BeginTx(t *testing.T) *sql.Tx {
      t.Helper()

      dsn := os.Getenv("DATABASE_URL")
      if dsn == "" {
              t.Skip("DATABASE_URL not set, skipping test that needs postgres")
      }

      conn, err := sql.Open("pgx", dsn)
      if err != nil {
              t.Fatalf("open db: %v", err)
      }

      tx, err := conn.Begin()
      if err != nil {
              t.Fatalf("begin tx: %v", err)
      }

      t.Cleanup(func() {
              tx.Rollback()
              conn.Close()
      })

      return tx
}