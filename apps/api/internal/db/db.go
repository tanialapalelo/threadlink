// Package db opens the Postgres database and applies its migrations.
package db

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib" // also the "pgx" driver for Migrate
)

const (
	// maxConns leaves room for others: Postgres takes 100 connections.
	maxConns = 20
	// statementTimeout ends a query that would keep the database busy. Not for
	// migrations, which have their own connection.
	statementTimeout = "10s"
)

// Querier is satisfied by both *sql.DB and *sql.Tx, so a repository works the
// same inside and outside a transaction.
type Querier interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

// Connect opens the database and checks that it answers.
func Connect(ctx context.Context, dsn string) (*sql.DB, error) {
	cfg, err := pgx.ParseConfig(dsn)
	if err != nil {
		return nil, fmt.Errorf("open database: %w", err)
	}
	cfg.RuntimeParams["statement_timeout"] = statementTimeout
	conn := stdlib.OpenDB(*cfg)
	conn.SetMaxOpenConns(maxConns)
	conn.SetMaxIdleConns(maxConns / 2) // the job workers ask all the time
	if err := conn.PingContext(ctx); err != nil {
		_ = conn.Close()
		return nil, fmt.Errorf("reach database: %w", err)
	}
	return conn, nil
}
