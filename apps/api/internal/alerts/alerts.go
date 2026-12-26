// Package alerts tells the maintainer about errors in the log.
package alerts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"sync"
	"time"
)

const (
	// quietFor is how long after an alert the next one may follow. The log has
	// every error, the alert only says that it is time to look.
	quietFor = 10 * time.Minute
	timeout  = 5 * time.Second
)

// Handler passes every record on, and sends the errors to a webhook as well.
type Handler struct {
	slog.Handler
	to *sender
}

type sender struct {
	url     string
	version string
	now     func() time.Time
	wait    sync.WaitGroup

	mu   sync.Mutex
	last time.Time
}

// New sends alerts to url, an incoming webhook of a chat app.
func New(next slog.Handler, url, version string) *Handler {
	return &Handler{next, &sender{url: url, version: version, now: time.Now}}
}

// Handle writes the record, and alerts if it is an error.
func (h *Handler) Handle(ctx context.Context, r slog.Record) error {
	if r.Level >= slog.LevelError && !clientLeft(r) {
		h.to.alert(r.Message)
	}
	return h.Handler.Handle(ctx, r)
}

// clientLeft reports whether the error is only that somebody closed the page
// while it was loading. That must not use up the one alert.
func clientLeft(r slog.Record) bool {
	left := false
	r.Attrs(func(a slog.Attr) bool {
		err, ok := a.Value.Any().(error)
		left = ok && errors.Is(err, context.Canceled)
		return !left
	})
	return left
}

// WithAttrs keeps the alerts on for a logger with more fields.
func (h *Handler) WithAttrs(attrs []slog.Attr) slog.Handler {
	return &Handler{h.Handler.WithAttrs(attrs), h.to}
}

// WithGroup is the same for a group.
func (h *Handler) WithGroup(name string) slog.Handler {
	return &Handler{h.Handler.WithGroup(name), h.to}
}

// Wait returns once the alerts on their way have been sent.
func (h *Handler) Wait() { h.to.wait.Wait() }

func (s *sender) alert(message string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if now := s.now(); now.Sub(s.last) >= quietFor {
		s.last = now
		s.wait.Go(func() { s.send(message) })
	}
}

// send leaves the details out: they stay on the server, in the log. It is
// silent when it fails, as an error about an alert would start another one.
func (s *sender) send(message string) {
	text := "ThreadLink API error: " + message + " (version " + s.version + "). The log has the details."
	// Slack reads "text", Discord reads "content".
	body, err := json.Marshal(map[string]string{"text": text, "content": text})
	if err != nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.url, bytes.NewReader(body))
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")
	if res, err := http.DefaultClient.Do(req); err == nil {
		_ = res.Body.Close()
	}
}
