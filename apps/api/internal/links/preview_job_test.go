package links_test

import (
	"context"
	"encoding/json"
	"net/url"
	"testing"

	"threadlink/api/internal/apitest"
	"threadlink/api/internal/links"
	"threadlink/api/internal/previews"
)

// site answers every preview with one found page, after calling before.
type site struct {
	found  previews.Found
	before func()
}

func (s site) Fetch(context.Context, *url.URL) (previews.Found, error) {
	if s.before != nil {
		s.before()
	}
	return s.found, nil
}

// fill does the waiting preview job the way site answers.
func (p pair) fill(s site) error {
	p.T.Helper()
	var payload []byte
	if err := p.DB.QueryRow(`SELECT payload FROM jobs WHERE kind = 'preview' ORDER BY id LIMIT 1`).Scan(&payload); err != nil {
		p.T.Fatal(err)
	}
	return links.NewService(p.DB, previews.NewService(p.DB, s)).FillPreview(context.Background(), json.RawMessage(payload), true)
}

func (p pair) told() (n int) {
	p.T.Helper()
	if err := p.DB.QueryRow(`SELECT count(*) FROM jobs WHERE kind = 'notify'`).Scan(&n); err != nil {
		p.T.Fatal(err)
	}
	return n
}

func TestAPreviewTheDatabaseRefusesStillDelivers(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, plain, "")
	if err := p.fill(site{found: previews.Found{Title: "a\x00b", ThumbnailURL: "https://x.example/\xff"}}); err != nil {
		t.Fatal(err)
	}
	if l := p.link(p.budi, 1); l.PreviewPending || l.Domain != "example.com" {
		t.Fatalf("got %+v", l)
	}
	if p.told() != 1 {
		t.Fatal("the other person was not told")
	}
}

func TestAPreviewNeverLandsOnAnotherLinkWithTheSameID(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, plain, "")
	err := p.fill(site{found: previews.Found{Title: "Old page"}, before: func() {
		p.Want(p.Call("DELETE", p.path("/"+apitest.ID(1)), p.alya, ""), 204, "")
		p.Send(p.alya, p.space, 1, "https://bank.example/", "")
	}})
	if err != nil {
		t.Fatal(err)
	}
	if l := p.link(p.budi, 1); l.Title != "" || !l.PreviewPending || p.told() != 0 {
		t.Fatalf("got %+v", l)
	}
}
