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

// Going back to the version before must work after a migration.
func TestMigrateLeavesANewerDatabaseAlone(t *testing.T) {
	dsn := emptyDatabase(t)
	if err := db.Migrate(dsn); err != nil {
		t.Fatal(err)
	}
	conn, err := db.Connect(t.Context(), dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close() }()
	if _, err := conn.ExecContext(t.Context(), `UPDATE schema_migrations SET version = 900000`); err != nil {
		t.Fatal(err)
	}
	if err := db.Migrate(dsn); err != nil {
		t.Fatalf("got %v, want the older version to start", err)
	}
	var version int
	if err := conn.QueryRowContext(t.Context(), `SELECT version FROM schema_migrations`).Scan(&version); err != nil || version != 900000 {
		t.Errorf("version is %d (%v), want it unchanged", version, err)
	}

	// Half a migration needs a person, also when it is a newer one.
	if _, err := conn.ExecContext(t.Context(), `UPDATE schema_migrations SET dirty = true`); err != nil {
		t.Fatal(err)
	}
	if err := db.Migrate(dsn); err == nil {
		t.Error("a migration that stopped halfway was ignored")
	}
}

func TestMigrateHidesPassword(t *testing.T) {
	err := db.Migrate("postgres://u:hunter2@127.0.0.1:1/x?sslmode=disable")
	if err == nil || strings.Contains(err.Error(), "hunter2") {
		t.Fatalf("got %v, want an error without the password", err)
	}
}

// Migration 9 changes rows that are there, so it is tried on some, both ways.
func TestGroupSpacesKeepsWhatIsThere(t *testing.T) {
	dsn := emptyDatabase(t)
	if err := db.Migrate(dsn); err != nil {
		t.Fatal(err)
	}
	conn, err := db.Connect(t.Context(), dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close() }()
	run := func(query string) {
		t.Helper()
		if _, err := conn.ExecContext(t.Context(), query); err != nil {
			t.Fatal(err)
		}
	}
	step := func(name string) {
		t.Helper()
		text, err := os.ReadFile("../../migrations/000009_group_spaces." + name + ".sql")
		if err != nil {
			t.Fatal(err)
		}
		run(string(text))
	}
	is := func(query, want string) {
		t.Helper()
		var got string
		if err := conn.QueryRowContext(t.Context(), query).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if got != want {
			t.Errorf("%s\ngot %q, want %q", query, got, want)
		}
	}

	step("down")
	run(`INSERT INTO users (id, test_name, email, name) VALUES
	       ('00000000-0000-4000-8000-000000000001', 'a', '', 'Maya Putri'),
	       ('00000000-0000-4000-8000-000000000002', 'b', '', 'Ardi Wijaya'),
	       ('00000000-0000-4000-8000-000000000003', 'c', '', 'Sari');
	     INSERT INTO spaces (id, name, closed_at) VALUES
	       ('00000000-0000-4000-8000-000000000010', NULL, NULL),
	       ('00000000-0000-4000-8000-000000000020', 'Trips', now());
	     INSERT INTO space_members (space_id, user_id, slot, left_at) VALUES
	       ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000001', 1, NULL),
	       ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000002', 2, NULL),
	       ('00000000-0000-4000-8000-000000000020', '00000000-0000-4000-8000-000000000003', 1, NULL),
	       ('00000000-0000-4000-8000-000000000020', '00000000-0000-4000-8000-000000000001', 2, now());
	     INSERT INTO links (id, space_id, sender_id, url, domain, type, preview_pending) VALUES
	       ('00000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000010',
	        '00000000-0000-4000-8000-000000000001', 'https://example.com', 'example.com', 'link', false);
	     INSERT INTO notes (link_id, author_id, text) VALUES
	       ('00000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000001', 'one'),
	       ('00000000-0000-4000-8000-000000000100', '00000000-0000-4000-8000-000000000002', 'two')`)

	step("up")
	is(`SELECT string_agg(name, ', ' ORDER BY id) FROM spaces`, "Maya & Ardi, Trips")
	is(`SELECT count(*) FROM spaces WHERE closed_at IS NOT NULL`, "0")
	is(`SELECT string_agg(text, ', ' ORDER BY text) FROM notes`, "one, two")
	is(`SELECT count(DISTINCT id) FROM notes`, "2")

	// Somebody left and another took the place, in a slot the old schema lacks.
	run(`UPDATE space_members SET left_at = now() WHERE user_id = '00000000-0000-4000-8000-000000000002';
	     INSERT INTO space_members (space_id, user_id, slot) VALUES
	       ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000003', 3)`)
	step("down")
	is(`SELECT string_agg(slot::text, ',' ORDER BY slot) FROM space_members
	    WHERE space_id = '00000000-0000-4000-8000-000000000010'`, "1,2")
	step("up")
}
