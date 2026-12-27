package links_test

import (
	"fmt"
	"net/url"
	"strings"
	"testing"

	"threadlink/api/internal/apitest"
	"threadlink/api/internal/links"
)

func (p pair) tag(token string, n int, name string) links.Link {
	p.T.Helper()
	return apitest.Read[links.Link](p.API,
		p.Want(p.Call("POST", p.path("/"+apitest.ID(n)+"/tags"), token, fmt.Sprintf(`{"name":%q}`, name)), 200, ""))
}

func (p pair) tags() []links.TagCount {
	p.T.Helper()
	return apitest.Read[struct{ Tags []links.TagCount }](p.API,
		p.Want(p.Call("GET", "/spaces/"+p.space+"/tags", p.alya, ""), 200, "")).Tags
}

func names(tags []links.Tag) string {
	out := make([]string, len(tags))
	for i, t := range tags {
		out[i] = t.Name
	}
	return strings.Join(out, ",")
}

func TestTagsAreShared(t *testing.T) {
	p := newPair(t)
	body := `{"id":%q,"url":"https://example.com","tags":["travel"," Work  ideas ","TRAVEL"]}`
	sent := apitest.Read[links.Link](p.API, p.Want(p.Call("POST", p.path(""), p.alya, fmt.Sprintf(body, apitest.ID(1))), 201, ""))
	if names(sent.Tags) != "travel,Work ideas" {
		t.Fatalf("got %+v", sent.Tags)
	}
	p.Send(p.budi, p.space, 2, plain, "")
	// The other person's spelling finds the same tag.
	if got := p.tag(p.budi, 2, "Travel"); names(got.Tags) != "travel" {
		t.Fatalf("got %+v", got.Tags)
	}
	all := p.tags()
	if len(all) != 2 || all[0].Name != "travel" || all[0].Links != 2 || all[1].Links != 1 {
		t.Fatalf("got %+v", all)
	}
	travel, work := "/spaces/"+p.space+"/tags/"+all[0].ID, "/spaces/"+p.space+"/tags/"+all[1].ID
	if got := p.list(p.alya, "?tag="+all[1].ID).Links; len(got) != 1 || got[0].ID != apitest.ID(1) {
		t.Fatalf("links with the tag: %+v", got)
	}

	p.Want(p.Call("PATCH", work, p.budi, `{"name":"TRAVEL"}`), 409, "tag_exists")
	p.Want(p.Call("PATCH", travel, p.budi, `{"name":"Travel"}`), 204, "") // only its capitals
	p.Want(p.Call("PATCH", work, p.budi, `{"name":"`+strings.Repeat("a", 31)+`"}`), 400, "bad_tag")
	p.Want(p.Call("PATCH", work, p.budi, `{"name":" "}`), 400, "bad_tag")
	p.Want(p.Call("PATCH", "/spaces/"+p.space+"/tags/x", p.budi, `{"name":"y"}`), 404, "not_found")

	off := apitest.Read[links.Link](p.API, p.Want(p.Call("DELETE", p.path("/"+apitest.ID(1)+"/tags/"+all[1].ID), p.budi, ""), 200, ""))
	if names(off.Tags) != "Travel" {
		t.Fatalf("got %+v", off.Tags)
	}
	p.Want(p.Call("DELETE", travel, p.budi, ""), 204, "")
	if l := p.link(p.alya, 1); len(l.Tags) != 0 {
		t.Fatalf("a deleted tag stays on the link: %+v", l)
	}
}

func TestAtMostTwentyTagsOnALink(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, plain, "")
	for i := range 20 {
		p.tag(p.alya, 1, fmt.Sprint("t", i))
	}
	p.tag(p.alya, 1, "T3") // there already
	p.Want(p.Call("POST", p.path("/"+apitest.ID(1)+"/tags"), p.alya, `{"name":"one more"}`), 409, "too_many_tags")
	if n := len(p.tags()); n != 20 {
		t.Fatalf("%d tags: the refused one was kept", n)
	}
}

func TestSavedIsPersonal(t *testing.T) {
	p := newPair(t)
	saved := func(token, query string) links.SavedPage {
		return apitest.Read[links.SavedPage](p.API, p.Want(p.Call("GET", "/saved"+query, token, ""), 200, ""))
	}
	p.Fill("Alya", p.space, 32)
	// Saved in the opposite order, so the time of saving decides.
	for i := 31; i >= 0; i-- {
		p.Want(p.Call("PUT", p.path("/"+apitest.ID(i)+"/saved"), p.budi, ""), 200, "")
	}
	first := saved(p.budi, "")
	if len(first.Links) != 30 || first.Next == nil || first.Links[0].ID != apitest.ID(0) || !first.Links[0].Saved {
		t.Fatalf("first page: %d links, %+v", len(first.Links), first.Links[0])
	}
	if last := saved(p.budi, "?cursor="+*first.Next); len(last.Links) != 2 || last.Next != nil || last.Links[1].ID != apitest.ID(31) {
		t.Fatalf("last page: %+v", last)
	}
	if got := saved(p.alya, ""); len(got.Links) != 0 {
		t.Fatalf("the other person's list: %+v", got)
	}
	if l := p.link(p.alya, 5); l.Saved {
		t.Fatalf("the other person sees %+v", l)
	}
	p.Want(p.Call("DELETE", p.path("/"+apitest.ID(0)+"/saved"), p.budi, ""), 200, "")
	if got := saved(p.budi, ""); got.Links[0].ID != apitest.ID(1) {
		t.Fatalf("after taking one off: %+v", got.Links[0])
	}
}

func TestSearch(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, "https://kyotojournal.com/november", "the Arashiyama section")
	p.Send(p.budi, p.space, 2, "https://open.spotify.com/episode/cafe", "the owner trained in Kyoto, 100% worth it")
	p.Send(p.budi, p.space, 3, pixar, "")
	p.Want(p.Call("POST", p.path("/"+apitest.ID(3)+"/tags"), p.budi, `{"name":"film night"}`), 200, "")
	p.DoJobs()

	me, other := p.Me(p.alya), p.Me(p.budi)
	for query, want := range map[string]string{
		"q=kyoto":                  "2,1",
		"q=KYOTO+arashiyama":       "1", // words in different places
		"q=kyoto+ramen":            "",
		"q=spotify":                "2",
		"q=night+pixar":            "3", // a tag and the title
		"q=100%25":                 "2",
		"q=%25":                    "2", // a character, not "anything"
		"q=_":                      "",
		"q=%5C":                    "",
		"q=":                       "3,2,1",
		"q=kyoto&from=" + me:       "1",
		"q=kyoto&from=" + other:    "2",
		"type=video":               "3",
		"q=kyoto&type=video":       "",
		"unseen=true&type=podcast": "2",
	} {
		page := p.list(p.alya, "?count=true&"+query)
		var got []string
		for _, l := range page.Links {
			got = append(got, strings.TrimLeft(l.ID[24:], "0"))
		}
		if strings.Join(got, ",") != want {
			t.Errorf("%s: got %v, want %s", query, got, want)
		}
		if page.Total == nil || *page.Total != len(got) {
			t.Errorf("%s: total %v, want %d", query, page.Total, len(got))
		}
	}
	if page := p.list(p.alya, "?count=true&q=kyoto&type=video"); *page.TotalAnywhere != 2 {
		t.Errorf("without the filters: %d, want 2", *page.TotalAnywhere)
	}
	if page := p.list(p.alya, "?q=kyoto"); page.Total != nil {
		t.Error("counted without being asked")
	}
	for _, bad := range []string{"from=x", "type=x", "tag=x", "q=%00", "q=%ff", "q=" + url.QueryEscape(strings.Repeat("a ", 11))} {
		p.Want(p.Call("GET", p.path("?"+bad), p.alya, ""), 400, "bad_request")
	}
}

func TestTooManyTagsInASpace(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, plain, "")
	p.Exec(`INSERT INTO tags (space_id, name) SELECT $1, 'tag ' || n FROM generate_series(1, 500) n`, p.space)
	add := func(name string) apitest.Response {
		return p.Call("POST", p.path("/"+apitest.ID(1)+"/tags"), p.alya, `{"name":"`+name+`"}`)
	}
	p.Want(add("one more"), 409, "too_many_tags")
	p.Want(add("tag 7"), 200, "")
	p.Want(add("\u200b"), 400, "bad_tag")
	p.Want(p.Call("GET", p.path("?q="+strings.Repeat("a", 201)), p.alya, ""), 400, "bad_request")
}
