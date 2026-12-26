package alerts

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestAlerts(t *testing.T) {
	var mu sync.Mutex
	var got []string
	srv := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		mu.Lock()
		defer mu.Unlock()
		got = append(got, string(body))
	}))
	defer srv.Close()

	var written strings.Builder
	h := New(slog.NewTextHandler(&written, nil), srv.URL, "abc123")
	now := time.Now()
	h.to.now = func() time.Time { return now }
	log := slog.New(h).With("part", "links")
	want := func(n int) {
		t.Helper()
		h.Wait()
		if len(got) != n {
			t.Fatalf("%d alerts, want %d: %v", len(got), n, got)
		}
	}

	log.Warn("slow")
	log.Error("closed", "error", fmt.Errorf("read links: %w", context.Canceled))
	want(0)
	log.Error("links failed", "error", "secret detail")
	log.Error("again")
	want(1)
	if !strings.Contains(got[0], "links failed (version abc123)") || strings.Contains(got[0], "secret") {
		t.Errorf("got %s", got[0])
	}
	now = now.Add(quietFor)
	log.WithGroup("g").Error("still")
	want(2)
	for _, text := range []string{"slow", "closed", "secret detail", "again", "still"} {
		if !strings.Contains(written.String(), text) {
			t.Errorf("the log misses %q", text)
		}
	}
}
