package jobs

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"sync"
	"testing"

	"threadlink/api/internal/testdb"
)

func TestAJobIsTriedThreeTimes(t *testing.T) {
	conn, ctx := testdb.New(t), context.Background()
	var lasts []bool
	r := NewRunner(conn, map[string]Handler{"x": func(_ context.Context, _ json.RawMessage, last bool) error {
		lasts = append(lasts, last)
		if len(lasts) == 2 {
			panic("a job that panics is a job that failed")
		}
		return errors.New("no")
	}}, slog.New(slog.DiscardHandler))

	if err := Add(ctx, conn, "x", map[string]string{"a": "b"}); err != nil {
		t.Fatal(err)
	}
	for i := range 3 {
		if did, err := r.Next(ctx); !did || err != nil {
			t.Fatalf("attempt %d: %v %v", i+1, did, err)
		}
		if did, _ := r.Next(ctx); did {
			t.Fatal("it was tried again without waiting")
		}
		if _, err := conn.Exec(`UPDATE jobs SET run_at = now()`); err != nil {
			t.Fatal(err)
		}
	}
	if did, _ := r.Next(ctx); did || len(lasts) != 3 || lasts[1] || !lasts[2] {
		t.Fatalf("attempts: %v", lasts)
	}
}

func TestTwoWorkersNeverShareAJob(t *testing.T) {
	conn, ctx := testdb.New(t), context.Background()
	var mu sync.Mutex
	seen := map[string]int{}
	r := NewRunner(conn, map[string]Handler{"x": func(_ context.Context, payload json.RawMessage, _ bool) error {
		mu.Lock()
		defer mu.Unlock()
		seen[string(payload)]++
		return nil
	}}, slog.New(slog.DiscardHandler))
	for i := range 40 {
		if err := Add(ctx, conn, "x", i); err != nil {
			t.Fatal(err)
		}
	}
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			for {
				// A worker can miss a row that another one is taking, so ask the table.
				var left int
				if err := conn.QueryRow(`SELECT count(*) FROM jobs`).Scan(&left); err != nil || left == 0 {
					return
				}
				if _, err := r.Next(ctx); err != nil {
					t.Error(err)
					return
				}
			}
		})
	}
	wg.Wait()
	if len(seen) != 40 {
		t.Fatalf("%d jobs done, want 40", len(seen))
	}
	for payload, times := range seen {
		if times != 1 {
			t.Errorf("job %s was done %d times", payload, times)
		}
	}
}

func TestAJobThatNeverEndedIsGivenUp(t *testing.T) {
	conn, ctx := testdb.New(t), context.Background()
	done := 0
	r := NewRunner(conn, map[string]Handler{"x": func(_ context.Context, _ json.RawMessage, last bool) error {
		if done++; !last {
			t.Error("not the last attempt")
		}
		return nil
	}}, slog.New(slog.DiscardHandler))
	// Cut off during the last attempt: done again. Cut off every time: dropped.
	for attempts, want := range map[int]int{MaxAttempts: 1, giveUpAfter: 0} {
		done = 0
		if err := Add(ctx, conn, "x", nil); err != nil {
			t.Fatal(err)
		}
		if _, err := conn.Exec(`UPDATE jobs SET attempts = $1`, attempts); err != nil {
			t.Fatal(err)
		}
		if did, err := r.Next(ctx); !did || err != nil {
			t.Fatalf("%v %v", did, err)
		}
		if did, _ := r.Next(ctx); did || done != want {
			t.Fatalf("after %d attempts it was done %d times, want %d", attempts, done, want)
		}
	}
}
