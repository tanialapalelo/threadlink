// Package jobs does work after the answer is sent, such as fetching a preview.
// Jobs are rows in Postgres, so they survive a restart and several copies of
// the API can share them.
package jobs

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"runtime/debug"
	"sync"
	"time"

	"threadlink/api/internal/db"
)

const (
	// MaxAttempts is how often a job is tried.
	MaxAttempts = 3
	// A last attempt that a restart cut off is done again, but not forever: the
	// job may be what stops the API.
	giveUpAfter = MaxAttempts + 2

	// lease is how long a job belongs to the worker that took it. Longer than
	// any job may take.
	lease      = 2 * time.Minute
	jobTimeout = time.Minute
	pollEvery  = 2 * time.Second
	// Jobs mostly wait for other sites. Enough workers that a few slow sites do
	// not hold up everyone.
	workers = 8
)

// Handler does one kind of job. last is true on the final attempt, so it can
// settle for less instead of failing.
type Handler func(ctx context.Context, payload json.RawMessage, last bool) error

// Add stores a job. Pass the transaction that makes the job necessary, so both
// happen or neither does.
func Add(ctx context.Context, q db.Querier, kind string, payload any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("write job: %w", err)
	}
	if _, err := q.ExecContext(ctx, `INSERT INTO jobs (kind, payload) VALUES ($1, $2)`, kind, string(body)); err != nil {
		return fmt.Errorf("add job: %w", err)
	}
	return nil
}

// Runner takes jobs and does them.
type Runner struct {
	db       *sql.DB
	handlers map[string]Handler
	log      *slog.Logger
	retryIn  time.Duration
}

// NewRunner does the kinds of job in handlers.
func NewRunner(conn *sql.DB, handlers map[string]Handler, log *slog.Logger) *Runner {
	return &Runner{db: conn, handlers: handlers, log: log, retryIn: 20 * time.Second}
}

// Run does jobs until ctx ends, and returns once the ones it started are done.
func (r *Runner) Run(ctx context.Context) {
	var wg sync.WaitGroup
	for range workers {
		wg.Go(func() {
			for ctx.Err() == nil {
				if did, err := r.Next(ctx); err != nil && ctx.Err() == nil {
					r.log.Error("take a job failed", "error", err)
				} else if did {
					continue
				}
				select {
				case <-ctx.Done():
				case <-time.After(pollEvery):
				}
			}
		})
	}
	wg.Wait()
}

// Next does one job, and reports false when none is waiting.
func (r *Runner) Next(ctx context.Context) (bool, error) {
	var (
		id       int64
		kind     string
		payload  []byte
		attempts int
	)
	err := r.db.QueryRowContext(ctx,
		`UPDATE jobs SET attempts = attempts + 1, run_at = now() + make_interval(secs => $1)
		 WHERE id = (SELECT id FROM jobs WHERE run_at <= now() ORDER BY run_at, id FOR UPDATE SKIP LOCKED LIMIT 1)
		 RETURNING id, kind, payload, attempts`, lease.Seconds()).Scan(&id, &kind, &payload, &attempts)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("take job: %w", err)
	}

	if attempts > giveUpAfter {
		r.log.Error("job given up", "kind", kind, "job", id)
		if _, err := r.db.ExecContext(ctx, `DELETE FROM jobs WHERE id = $1`, id); err != nil {
			return true, fmt.Errorf("give up job: %w", err)
		}
		return true, nil
	}

	// Stopping the API lets a job that has started finish.
	jobCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), jobTimeout)
	defer cancel()
	last := attempts >= MaxAttempts
	if err := r.do(jobCtx, kind, payload, last); err != nil {
		// The kind and ID only: the error can hold a person's link.
		r.log.Warn("job failed", "kind", kind, "job", id, "attempt", attempts, "last", last)
		if !last {
			_, err := r.db.ExecContext(jobCtx, `UPDATE jobs SET run_at = now() + make_interval(secs => $2) WHERE id = $1`,
				id, r.retryIn.Seconds()*float64(attempts))
			if err != nil {
				return true, fmt.Errorf("put job back: %w", err)
			}
			return true, nil
		}
	}
	if _, err := r.db.ExecContext(jobCtx, `DELETE FROM jobs WHERE id = $1`, id); err != nil {
		return true, fmt.Errorf("finish job: %w", err)
	}
	return true, nil
}

func (r *Runner) do(ctx context.Context, kind string, payload json.RawMessage, last bool) (err error) {
	defer func() {
		if v := recover(); v != nil {
			r.log.Error("panic in a job", "kind", kind, "value", v, "stack", string(debug.Stack()))
			err = errors.New("panic")
		}
	}()
	handle, ok := r.handlers[kind]
	if !ok {
		return fmt.Errorf("no handler for %q", kind)
	}
	return handle(ctx, payload, last)
}
