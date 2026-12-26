// Package previews finds the title and picture of a link.
package previews

import (
	"context"
	"database/sql"
	"errors"
	"log/slog"
	"net/url"
	"time"

	"threadlink/api/internal/safehttp"
)

const keepFor = 24 * time.Hour

// ErrNoAnswer means the site did not answer now. Later it may.
var ErrNoAnswer = errors.New("site did not answer")

// Preview describes a link. Title and thumbnail are empty when the site gave
// none; the domain and type are always there.
type Preview struct {
	URL          string `json:"url"`
	Title        string `json:"title"`
	ThumbnailURL string `json:"thumbnail_url"`
	Domain       string `json:"domain"`
	Type         string `json:"type"`
}

// Service finds previews, and remembers them for a day.
type Service struct {
	db      *sql.DB
	fetcher Fetcher
}

// NewService asks fetcher about links it does not remember.
func NewService(db *sql.DB, fetcher Fetcher) *Service {
	return &Service{db: db, fetcher: fetcher}
}

// Known returns what can be said without asking the site, and whether that is
// all there is to know.
func (s *Service) Known(ctx context.Context, u *url.URL) (p Preview, complete bool, err error) {
	f, ok, err := repository{s.db}.get(ctx, u.String(), keepFor)
	if err != nil {
		return Preview{}, false, err
	}
	return describe(u, f), ok, nil
}

// Find returns the preview, asking the site if needed. Any error comes with
// what is known anyway; it is ErrNoAnswer when only the site is to blame.
func (s *Service) Find(ctx context.Context, u *url.URL) (Preview, error) {
	p, complete, err := s.Known(ctx, u)
	if err != nil {
		return describe(u, Found{}), err
	}
	if complete {
		return p, nil
	}
	fetchCtx, cancel := context.WithTimeout(ctx, safehttp.Timeout)
	defer cancel()
	f, err := s.fetcher.Fetch(fetchCtx, u)
	if err != nil {
		// Without the cause: it can hold the full address.
		return p, ErrNoAnswer
	}
	// Not with fetchCtx, which a slow site may have used up.
	return describe(u, f), repository{s.db}.put(ctx, u.String(), f)
}

func describe(u *url.URL, f Found) Preview {
	kind := typeByAddress(u)
	if kind == TypeLink && f.Type != "" {
		kind = f.Type
	}
	return Preview{URL: u.String(), Title: f.Title, ThumbnailURL: f.ThumbnailURL, Domain: Domain(u), Type: kind}
}

// KeepClean drops previews that are too old, now and every hour, until ctx
// ends. What people looked up is not kept longer than promised.
func (s *Service) KeepClean(ctx context.Context, log *slog.Logger) {
	for {
		if err := (repository{s.db}).dropOld(ctx, keepFor); err != nil && ctx.Err() == nil {
			log.Error("clean up previews failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Hour):
		}
	}
}
