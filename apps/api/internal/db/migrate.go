package db

import (
	"database/sql"
	"errors"
	"fmt"
	"io/fs"

	"github.com/golang-migrate/migrate/v4"
	migratepgx "github.com/golang-migrate/migrate/v4/database/pgx/v5"
	"github.com/golang-migrate/migrate/v4/source"
	"github.com/golang-migrate/migrate/v4/source/iofs"

	"threadlink/api/migrations"
)

// Migrate applies every migration that has not run yet. A database that a later
// version migrated is left alone, so going back a version works. golang-migrate
// holds a Postgres lock meanwhile, so several copies of the API may start
// together.
func Migrate(dsn string) (err error) {
	conn, err := sql.Open("pgx", dsn)
	if err != nil {
		return fmt.Errorf("open database for migrations: %w", err)
	}
	defer func() { _ = conn.Close() }()

	target, err := migratepgx.WithInstance(conn, &migratepgx.Config{})
	if err != nil {
		return fmt.Errorf("reach database for migrations: %w", err)
	}
	files, err := iofs.New(migrations.FS, ".")
	if err != nil {
		return fmt.Errorf("read migrations: %w", err)
	}
	m, err := migrate.NewWithInstance("iofs", files, "pgx5", target)
	if err != nil {
		return fmt.Errorf("prepare migrations: %w", err)
	}
	defer func() {
		sourceErr, targetErr := m.Close()
		err = errors.Join(err, sourceErr, targetErr)
	}()

	err = m.Up()
	if errors.Is(err, migrate.ErrNoChange) {
		return nil
	}
	if errors.Is(err, fs.ErrNotExist) {
		if newer, versionErr := databaseIsNewer(m, files); versionErr != nil {
			return versionErr
		} else if newer {
			return nil
		}
	}
	if err != nil {
		return fmt.Errorf("apply migrations: %w", err)
	}
	return nil
}

// databaseIsNewer tells whether a later version of the API migrated the
// database. This one can still use it, because migrations only add things.
func databaseIsNewer(m *migrate.Migrate, files source.Driver) (bool, error) {
	current, _, err := m.Version()
	if err != nil {
		return false, fmt.Errorf("read database version: %w", err)
	}
	newest, err := files.First()
	for err == nil {
		var next uint
		if next, err = files.Next(newest); err == nil {
			newest = next
		}
	}
	if !errors.Is(err, fs.ErrNotExist) {
		return false, fmt.Errorf("list migrations: %w", err)
	}
	return current > newest, nil
}
