// Package previews finds the title and picture of a link.
package previews

import (
	"context"
	"database/sql"
	"net/url"
	"time"

	"threadlink/api/internal/safehttp"
)

const keepFor = 24 * time.Hour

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

// Find returns the preview, asking the site if needed. When the site does not
// answer in time, the error comes with what is known anyway.
func (s *Service) Find(ctx context.Context, u *url.URL) (Preview, error) {
	p, complete, err := s.Known(ctx, u)
	if err != nil || complete {
		return p, err
	}
	ctx, cancel := context.WithTimeout(ctx, safehttp.Timeout)
	defer cancel()
	f, err := s.fetcher.Fetch(ctx, u)
	if err != nil {
		return p, err
	}
	if err := (repository{s.db}).put(ctx, u.String(), f, keepFor); err != nil {
		return p, err
	}
	return describe(u, f), nil
}

func describe(u *url.URL, f Found) Preview {
	kind := typeByAddress(u)
	if kind == TypeLink && f.Type != "" {
		kind = f.Type
	}
	return Preview{URL: u.String(), Title: f.Title, ThumbnailURL: f.ThumbnailURL, Domain: Domain(u), Type: kind}
}
