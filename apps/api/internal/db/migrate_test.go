package db_test

import (
	"context"
	"crypto/rand"
	"database/sql"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"

	"threadlink/api/internal/db"
)

// emptyDatabase cannot use testdb: testdb depends on the package under test.
func emptyDatabase(t *testing.T) string {
	t.Helper()
	ctx := context.Background()

	adminDSN := os.Getenv("TEST_DATABASE_URL")
	if adminDSN == "" {
		adminDSN = "postgres://threadlink:threadlink@localhost:5434/threadlink?sslmode=disable"
	}
	admin, err := sql.Open("pgx", adminDSN)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { _ = admin.Close() })

	name := "test_" + strings.ToLower(rand.Text())
	if _, err := admin.ExecContext(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatalf("create database (start it with `docker compose up -d --wait db`): %v", err)
	}
	t.Cleanup(func() {
		_, _ = admin.ExecContext(context.Background(), "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)")
	})

	u, err := url.Parse(adminDSN)
	if err != nil {
		t.Fatalf("parse dsn: %v", err)
	}
	u.Path = "/" + name
	return u.String()
}

func TestMigrateTwiceIsFine(t *testing.T) {
	dsn := emptyDatabase(t)
	for i := range 2 {
		if err := db.Migrate(dsn); err != nil {
			t.Fatalf("run %d: %v", i+1, err)
		}
	}

	conn, err := db.Connect(context.Background(), dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer func() { _ = conn.Close() }()
	var users int
	if err := conn.QueryRowContext(context.Background(), `SELECT count(*) FROM users`).Scan(&users); err != nil {
		t.Fatalf("users table: %v", err)
	}
}

func TestMigrateFromFourCopies(t *testing.T) {
	dsn := emptyDatabase(t)
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			if err := db.Migrate(dsn); err != nil {
				t.Errorf("migrate: %v", err)
			}
		})
	}
	wg.Wait()
}

func TestMigrateHidesPassword(t *testing.T) {
	err := db.Migrate("postgres://u:hunter2@127.0.0.1:1/x?sslmode=disable")
	if err == nil || strings.Contains(err.Error(), "hunter2") {
		t.Fatalf("got %v, want an error without the password", err)
	}
}
