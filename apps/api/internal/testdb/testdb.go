// Package testdb gives each test its own new, migrated Postgres database.
//
// Tests use a real Postgres, never a mock, and never skip without one.
package testdb

import (
	"context"
	"crypto/rand"
	"database/sql"
	"net/url"
	"os"
	"strings"
	"testing"

	"threadlink/api/internal/db"
)

// The local development database; the password is public on purpose.
const defaultDSN = "postgres://threadlink:threadlink@localhost:5434/threadlink?sslmode=disable" //nolint:gosec // G101: not a secret

// New creates an empty database, applies every migration and returns a
// connection to it. The database is dropped when the test ends.
func New(t *testing.T) *sql.DB {
	t.Helper()
	ctx := context.Background()

	adminDSN := os.Getenv("TEST_DATABASE_URL")
	if adminDSN == "" {
		adminDSN = defaultDSN
	}
	admin, err := db.Connect(ctx, adminDSN)
	if err != nil {
		t.Fatalf("tests need Postgres, start it with `make db` (docker compose up -d --wait db): %v", err)
	}
	t.Cleanup(func() { _ = admin.Close() })

	name := "test_" + strings.ToLower(rand.Text())
	if _, err := admin.ExecContext(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatalf("create test database: %v", err)
	}
	t.Cleanup(func() {
		_, _ = admin.ExecContext(context.Background(), "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)")
	})

	u, err := url.Parse(adminDSN)
	if err != nil {
		t.Fatalf("parse test database address: %v", err)
	}
	u.Path = "/" + name
	dsn := u.String()

	if err := db.Migrate(dsn); err != nil {
		t.Fatalf("migrate test database: %v", err)
	}
	conn, err := db.Connect(ctx, dsn)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	return conn
}
