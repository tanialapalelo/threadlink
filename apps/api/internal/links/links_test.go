package links_test

import (
	"fmt"
	"strings"
	"sync"
	"testing"

	"threadlink/api/internal/apitest"
	"threadlink/api/internal/links"
)

const (
	pixar = "https://www.youtube.com/watch?v=pixar"
	plain = "https://example.com/a"
)

type pair struct {
	*apitest.API
	alya, budi, space string
}

func newPair(t *testing.T) pair {
	t.Helper()
	a := apitest.New(t)
	alya, budi := a.SignIn("Alya"), a.SignIn("Budi")
	return pair{a, alya, budi, a.Space(alya, budi)}
}

func (p pair) path(rest string) string { return "/spaces/" + p.space + "/links" + rest }

func (p pair) link(token string, n int) links.Link {
	p.T.Helper()
	return apitest.Read[links.Link](p.API, p.Want(p.Call("GET", p.path("/"+apitest.ID(n)), token, ""), 200, ""))
}

func (p pair) list(token, query string) links.Page {
	p.T.Helper()
	return apitest.Read[links.Page](p.API, p.Want(p.Call("GET", p.path(query), token, ""), 200, ""))
}

func TestSendOpenAndSeen(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, pixar, "  start at 4:30\r\nreally ")

	mine := p.link(p.alya, 1)
	if !mine.Mine || mine.Unseen || mine.Type != "video" || mine.Domain != "youtube.com" ||
		len(mine.Notes) != 1 || mine.Notes[0] != (links.Note{Mine: true, Text: "start at 4:30\nreally"}) {
		t.Fatalf("sender sees %+v", mine)
	}
	page := p.list(p.budi, "?unseen=true")
	if len(page.Links) != 1 || page.Unseen != 1 || page.Links[0].Mine || !page.Links[0].Unseen || page.Links[0].Notes[0].Mine {
		t.Fatalf("the other person sees %+v", page)
	}
	// The sender opening it says nothing about the other person.
	p.Want(p.Call("PUT", p.path("/"+apitest.ID(1)+"/seen"), p.alya, ""), 204, "")
	if p.list(p.budi, "").Unseen != 1 {
		t.Fatal("the sender marked it seen for the other person")
	}
	for range 2 {
		p.Want(p.Call("PUT", p.path("/"+apitest.ID(1)+"/seen"), p.budi, ""), 204, "")
	}
	if page := p.list(p.budi, "?unseen=true"); len(page.Links) != 0 || page.Unseen != 0 {
		t.Fatalf("after opening: %+v", page)
	}
}

func TestAPreviewThatWasNotReadyComesLater(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, pixar, "")
	if l := p.link(p.budi, 1); !l.PreviewPending || l.Title != "" {
		t.Fatalf("before the job: %+v", l)
	}
	p.DoJobs()
	if l := p.link(p.budi, 1); l.PreviewPending || l.Title != "How Pixar builds a world in 90 seconds" {
		t.Fatalf("after the job: %+v", l)
	}
	// Now it is remembered, so the next one has it at once.
	p.Send(p.budi, p.space, 2, pixar, "")
	if l := p.link(p.alya, 2); l.PreviewPending || l.Title == "" {
		t.Fatalf("second time: %+v", l)
	}
	// A link deleted before its turn is no problem.
	p.Send(p.alya, p.space, 3, plain, "")
	p.Want(p.Call("DELETE", p.path("/"+apitest.ID(3)), p.alya, ""), 204, "")
	p.DoJobs()
}

func TestSendingTwiceAddsOneLink(t *testing.T) {
	p := newPair(t)
	var wg sync.WaitGroup
	for range 5 {
		wg.Go(func() {
			res := p.Call("POST", p.path(""), p.alya, fmt.Sprintf(`{"id":%q,"url":%q,"note":"hi"}`, apitest.ID(1), plain))
			if res.Status != 201 {
				t.Errorf("got %d %s", res.Status, res.Raw)
			}
		})
	}
	wg.Wait()
	if n := len(p.list(p.alya, "").Links); n != 1 {
		t.Fatalf("%d links", n)
	}
	// The same address under a new ID is a second link.
	p.Send(p.alya, p.space, 2, plain, "")
	if n := len(p.list(p.alya, "").Links); n != 2 {
		t.Fatalf("%d links", n)
	}
	// An ID that somebody else used is refused, in this space and in another.
	body := fmt.Sprintf(`{"id":%q,"url":%q}`, apitest.ID(1), plain)
	p.Want(p.Call("POST", p.path(""), p.budi, body), 409, "id_taken")
	citra := p.SignIn("Citra")
	p.Want(p.Call("POST", "/spaces/"+p.Space(citra)+"/links", citra, body), 409, "id_taken")
}

func TestWhatCannotBeSent(t *testing.T) {
	p := newPair(t)
	for body, code := range map[string]string{
		`nope`:                                   "bad_request",
		`{"id":"x","url":"https://example.com"}`: "bad_request",
		`{"id":"` + apitest.ID(1) + `","url":"javascript:alert(1)"}`:                                            "bad_url",
		`{"id":"` + apitest.ID(1) + `","url":"https://example.com","note":"` + strings.Repeat("é", 1001) + `"}`: "note_too_long",
		`{"id":"` + apitest.ID(1) + `","url":"https://example.com/` + strings.Repeat("a", 2048) + `"}`:          "bad_url",
	} {
		p.Want(p.Call("POST", p.path(""), p.alya, body), 400, code)
	}
	// Control characters would be refused by the database.
	res := p.Call("POST", p.path(""), p.alya, `{"id":"`+apitest.ID(1)+`","url":"https://example.com","note":"a\u0000b"}`)
	if p.Want(res, 201, ""); p.link(p.alya, 1).Notes[0].Text != "ab" {
		t.Fatalf("got %s", res.Raw)
	}
}

func TestPagesNewestFirst(t *testing.T) {
	p := newPair(t)
	p.Fill("Alya", p.space, 65)
	// Most share their time with another, so the ID has to decide.
	p.Exec(`UPDATE links SET created_at = date_trunc('hour', created_at)`)
	var got []string
	query := ""
	for pages := 1; ; pages++ {
		page := p.list(p.budi, query)
		for _, l := range page.Links {
			got = append(got, l.ID)
		}
		if page.Unseen != 65 {
			t.Fatalf("unseen: %d", page.Unseen)
		}
		if page.Next == nil {
			if pages != 3 {
				t.Fatalf("%d pages", pages)
			}
			break
		}
		query = "?cursor=" + *page.Next
	}
	for i, id := range got {
		if id != apitest.ID(64-i) {
			t.Fatalf("place %d has %s", i, id)
		}
	}
	for _, bad := range []string{"x", "%00", "OTk5OTk5OTk5OTk5OTk5OTk5OS54", "LTEuMDAwMDAwMDAtMDAwMC00MDAwLTgwMDAtMDAwMDAwMDAwMDAx"} {
		p.Want(p.Call("GET", p.path("?cursor="+bad), p.alya, ""), 400, "bad_request")
	}
}

func TestNothingChangedIs304(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, plain, "")
	tag := func() string { return p.Want(p.Call("GET", p.path(""), p.budi, ""), 200, "").Header.Get("ETag") }
	ask := func(tag string) int { return p.Call("GET", p.path(""), p.budi, "", "If-None-Match", tag).Status }

	last := tag()
	if ask(last) != 304 || ask("W/"+last) != 304 {
		t.Fatal("nothing changed, and it was not a 304")
	}
	// The other person sees different answers, so their copy is no use.
	if res := p.Call("GET", p.path(""), p.alya, "", "If-None-Match", last); res.Status != 200 || res.Header.Get("Cache-Control") != "no-store" {
		t.Fatalf("the other person: got %d %v", res.Status, res.Header)
	}
	p.tag(p.alya, 1, "travel")
	tagPath := "/spaces/" + p.space + "/tags/" + p.tags()[0].ID
	last = tag()
	one := p.path("/" + apitest.ID(1))
	for _, write := range [][4]string{
		{"PUT", one + "/seen", p.budi, ""},
		{"PUT", one + "/note", p.budi, `{"text":"yes"}`},
		{"DELETE", one + "/note", p.budi, ""},
		{"PUT", one + "/saved", p.budi, ""},
		{"DELETE", one + "/saved", p.budi, ""},
		{"POST", one + "/tags", p.budi, `{"name":"kyoto"}`},
		{"PATCH", tagPath, p.budi, `{"name":"trips"}`},
		{"DELETE", one + tagPath[len("/spaces/"+p.space):], p.budi, ""},
		{"DELETE", tagPath, p.budi, ""},
		{"PATCH", "/spaces/" + p.space, p.alya, `{"name":"Us"}`},
		{"DELETE", one, p.alya, ""},
	} {
		if res := p.Call(write[0], write[1], write[2], write[3]); res.Status >= 300 {
			t.Fatalf("%v: %d %s", write, res.Status, res.Raw)
		}
		if ask(last) != 200 {
			t.Errorf("%s %s did not count as a change", write[0], write[1])
		}
		last = tag()
	}
	p.Send(p.alya, p.space, 2, pixar, "")
	last = tag()
	if p.DoJobs(); ask(last) != 200 {
		t.Error("a preview that came later did not count as a change")
	}
}

// Each link can make this server call another site.
func TestSendingIsLimitedPerPerson(t *testing.T) {
	p := newPair(t)
	for i := range 30 {
		p.Send(p.alya, p.space, i, plain, "")
	}
	body := fmt.Sprintf(`{"id":%q,"url":%q}`, apitest.ID(30), plain)
	p.Want(p.Call("POST", p.path(""), p.alya, body), 429, "too_many_tries")
	p.Want(p.Call("POST", "/link-previews", p.alya, `{"url":"https://example.com"}`), 429, "too_many_tries")
	p.Want(p.Call("POST", p.path(""), p.budi, body), 201, "")
}

func TestNotesFromBoth(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, plain, "look")
	note := p.path("/" + apitest.ID(1) + "/note")
	p.Want(p.Call("PUT", note, p.budi, `{"text":"nice"}`), 200, "")
	p.Want(p.Call("PUT", note, p.budi, `{"text":"very nice"}`), 200, "")

	want := []links.Note{{Mine: false, Text: "look"}, {Mine: true, Text: "very nice"}}
	if got := p.link(p.budi, 1).Notes; len(got) != 2 || got[0] != want[0] || got[1] != want[1] {
		t.Fatalf("got %+v", got)
	}
	// Each person changes only their own.
	p.Want(p.Call("DELETE", note, p.alya, ""), 200, "")
	if got := p.link(p.alya, 1).Notes; len(got) != 1 || got[0].Text != "very nice" || got[0].Mine {
		t.Fatalf("got %+v", got)
	}
	p.Want(p.Call("PUT", note, p.budi, `{"text":"  "}`), 200, "")
	if got := p.link(p.alya, 1).Notes; len(got) != 0 {
		t.Fatalf("an empty note stays: %+v", got)
	}
	p.Want(p.Call("PUT", note, p.budi, `{}`), 400, "bad_request")
	p.Want(p.Call("PUT", note, p.budi, `{"text":"`+strings.Repeat("a", 1001)+`"}`), 400, "note_too_long")
}

func TestOnlyTheSenderDeletes(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, plain, "look")
	one := p.path("/" + apitest.ID(1))
	p.Want(p.Call("DELETE", one, p.budi, ""), 404, "not_found")
	p.Want(p.Call("DELETE", one, p.alya, ""), 204, "")
	p.Want(p.Call("GET", one, p.budi, ""), 404, "not_found")
	p.Want(p.Call("GET", p.path("/not-an-id"), p.alya, ""), 404, "not_found")
}

// Accepting an invite deletes a space the person is alone in, but never one
// that holds links.
func TestALoneSpaceWithLinksIsNotReplaced(t *testing.T) {
	a := apitest.New(t)
	alya, budi := a.SignIn("Alya"), a.SignIn("Budi")
	own := a.Space(alya)
	a.Send(alya, own, 1, plain, "keep me")
	other := apitest.Read[struct{ Invite struct{ Code string } }](a, a.Want(a.Call("POST", "/spaces", budi, `{}`), 201, ""))

	a.Want(a.Call("POST", "/invites/"+other.Invite.Code+"/accept", alya, ""), 409, "already_in_space")
	a.Want(a.Call("GET", "/spaces/"+own+"/links/"+apitest.ID(1), alya, ""), 200, "")
}

func TestWhoIsTold(t *testing.T) {
	p := newPair(t)
	told := func(want string) {
		t.Helper()
		var got string
		if err := p.DB.QueryRow(`SELECT COALESCE(string_agg(payload->>'about', ',' ORDER BY run_at, id), '') FROM jobs WHERE kind = 'notify'`).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if got != want {
			t.Fatalf("got %q, want %q", got, want)
		}
		p.DoJobs()
	}
	// The message has the title in it, so it waits for the preview.
	p.Send(p.alya, p.space, 1, pixar, "start at 4:30")
	told("")
	p.Send(p.alya, p.space, 2, pixar, "")
	told("link")

	note := func(token, text string) {
		p.Want(p.Call("PUT", p.path("/"+apitest.ID(1)+"/note"), token, fmt.Sprintf(`{"text":%q}`, text)), 200, "")
	}
	note(p.budi, "love this")
	told("note")
	note(p.budi, "love this!")
	note(p.alya, "start at 4:35")
	told("") // corrections are no news
}
