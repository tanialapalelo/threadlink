package links_test

import (
	"fmt"
	"strings"
	"sync"
	"testing"
	"time"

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
		len(mine.Notes) != 1 || !mine.Notes[0].Mine || mine.Notes[0].Text != "start at 4:30\nreally" || mine.Notes[0].Author.Name != "Alya" {
		t.Fatalf("sender sees %+v", mine)
	}
	page := p.list(p.budi, "?unseen=true")
	if len(page.Links) != 1 || page.Unseen != 1 || page.Links[0].Mine || page.Links[0].Sender.Name != "Alya" || !page.Links[0].Unseen || page.Links[0].Notes[0].Mine {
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
	if by := p.link(p.alya, 1).SeenBy; len(by) != 1 || by[0].Name != "Budi" {
		t.Fatalf("seen by %+v", by)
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
	p.Exec(`UPDATE space_members SET joined_at = '2026-11-01'`)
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
	theirs := "/notes/" + apitest.ID(7)
	one := p.path("/" + apitest.ID(1))
	for _, write := range [][4]string{
		{"PUT", one + "/seen", p.budi, ""},
		{"POST", one + "/notes", p.budi, `{"id":"` + apitest.ID(7) + `","text":"yes"}`},
		{"PATCH", one + theirs, p.budi, `{"text":"yes!"}`},
		{"DELETE", one + theirs, p.budi, ""},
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

func (p pair) note(token string, link, note int, text string) apitest.Response {
	p.T.Helper()
	return p.Call("POST", p.path("/"+apitest.ID(link)+"/notes"), token, fmt.Sprintf(`{"id":%q,"text":%q}`, apitest.ID(note), text))
}

func texts(l links.Link) string {
	out := make([]string, len(l.Notes))
	for i, n := range l.Notes {
		out[i] = n.Author.Name + ": " + n.Text
	}
	return strings.Join(out, " | ")
}

func TestNotesAreAConversation(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, plain, "look")
	p.Send(p.alya, p.space, 2, plain, "")
	p.Want(p.note(p.budi, 1, 11, "nice"), 200, "")
	p.Want(p.note(p.alya, 1, 12, "right?"), 200, "")
	p.Want(p.note(p.budi, 1, 13, "going back"), 200, "")
	p.Want(p.note(p.budi, 1, 13, "going back"), 200, "") // sent again after a lost answer
	l := p.link(p.budi, 1)
	if got := texts(l); got != "Alya: look | Budi: nice | Alya: right? | Budi: going back" || l.NoteCount != 4 || l.Notes[0].Mine || !l.Notes[1].Mine {
		t.Fatalf("got %s, %+v", got, l)
	}
	// A list has the first one, and how many there are.
	if got := p.list(p.budi, "").Links[1]; texts(got) != "Alya: look" || got.NoteCount != 4 {
		t.Fatalf("got %+v", got)
	}
	// A search shows the note it found.
	if got := p.list(p.budi, "?q=right").Links[0]; texts(got) != "Alya: right?" || got.NoteCount != 4 {
		t.Fatalf("got %+v", got)
	}
	recent := apitest.Read[struct{ Notes []links.RecentNote }](p.API, p.Want(p.Call("GET", "/spaces/"+p.space+"/notes", p.alya, ""), 200, "")).Notes
	if len(recent) != 4 || recent[0].Text != "going back" || recent[0].Author.Name != "Budi" || recent[0].Link.ID != apitest.ID(1) || recent[0].Link.Domain != "example.com" {
		t.Fatalf("got %+v", recent)
	}

	one := p.path("/" + apitest.ID(1) + "/notes/")
	p.Want(p.Call("PATCH", one+apitest.ID(11), p.budi, `{"text":"very nice"}`), 200, "")
	p.Want(p.Call("PATCH", one+apitest.ID(12), p.budi, `{"text":"x"}`), 404, "not_found")
	p.Want(p.Call("PATCH", one+apitest.ID(11), p.budi, `{"text":" "}`), 400, "bad_request")
	p.Want(p.Call("PATCH", p.path("/"+apitest.ID(2)+"/notes/"+apitest.ID(11)), p.budi, `{"text":"x"}`), 404, "not_found")
	p.Want(p.Call("DELETE", one+apitest.ID(12), p.budi, ""), 404, "not_found")
	p.Want(p.Call("DELETE", one+apitest.ID(13), p.budi, ""), 200, "")
	p.Want(p.Call("DELETE", one+apitest.ID(11), p.alya, ""), 200, "") // the owner can
	if got := texts(p.link(p.budi, 1)); got != "Alya: look | Alya: right?" {
		t.Fatalf("got %s", got)
	}

	for text, code := range map[string]string{"  ": "bad_request", strings.Repeat("a", 1001): "note_too_long"} {
		p.Want(p.note(p.budi, 1, 14, text), 400, code)
	}
	p.Want(p.Call("POST", p.path("/"+apitest.ID(1)+"/notes"), p.budi, `{"text":"no ID"}`), 400, "bad_request")
	p.Want(p.note(p.budi, 1, 12, "an ID of somebody else"), 409, "id_taken")
	p.Want(p.note(p.alya, 2, 12, "an ID of another link"), 409, "id_taken")
}

func TestAtMostTwoHundredNotes(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, plain, "")
	p.Exec(`INSERT INTO notes (link_id, author_id, text) SELECT $1, sender_id, 'x' FROM links, generate_series(1, 199)`, apitest.ID(1))
	p.Want(p.note(p.budi, 1, 11, "last"), 200, "")
	p.Want(p.note(p.budi, 1, 12, "one more"), 409, "too_many_notes")
	if n := p.link(p.budi, 1).NoteCount; n != 200 {
		t.Fatalf("%d notes", n)
	}
}

func TestTheSenderAndTheOwnerDelete(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, plain, "look")
	p.Send(p.budi, p.space, 2, plain, "")
	p.Send(p.budi, p.space, 3, plain, "")
	one := p.path("/" + apitest.ID(1))
	p.Want(p.Call("DELETE", one, p.budi, ""), 404, "not_found")
	p.Want(p.Call("DELETE", one, p.alya, ""), 204, "")
	p.Want(p.Call("GET", one, p.budi, ""), 404, "not_found")
	p.Want(p.Call("DELETE", p.path("/"+apitest.ID(2)), p.budi, ""), 204, "")
	p.Want(p.Call("DELETE", p.path("/"+apitest.ID(3)), p.alya, ""), 204, "")
	p.Want(p.Call("GET", p.path("/not-an-id"), p.alya, ""), 404, "not_found")
}

func TestThreePeople(t *testing.T) {
	a := apitest.New(t)
	alya, budi, citra := a.SignIn("Alya"), a.SignIn("Budi"), a.SignIn("Citra")
	p := pair{a, alya, budi, a.Space(alya, budi)}
	p.Send(alya, p.space, 1, plain, "before Citra")
	code := apitest.Read[struct{ Invite struct{ Code string } }](a, a.Want(a.Call("GET", "/spaces/"+p.space, alya, ""), 200, "")).Invite.Code
	a.Want(a.Call("POST", "/invites/"+code+"/accept", citra, ""), 200, "")
	p.Send(alya, p.space, 2, plain, "")
	p.Send(budi, p.space, 3, plain, "")

	// Everyone has their own marks. What was sent before joining is not new.
	seen := func(token string, n int) {
		p.Want(p.Call("PUT", p.path("/"+apitest.ID(n)+"/seen"), token, ""), 204, "")
	}
	seen(budi, 2)
	for token, want := range map[string]int{alya: 1, budi: 1, citra: 2} {
		if got := p.list(token, "").Unseen; got != want {
			t.Errorf("got %d unseen, want %d", got, want)
		}
	}
	seen(citra, 2)
	seen(citra, 1) // an old one still says who opened it
	if by := p.link(alya, 2).SeenBy; len(by) != 2 || by[0].Name != "Budi" || by[1].Name != "Citra" {
		t.Fatalf("seen by %+v", by)
	}
	if by := p.link(alya, 1).SeenBy; len(by) != 1 || by[0].Name != "Citra" {
		t.Fatalf("seen by %+v", by)
	}
	if got := p.list(citra, "?from="+a.Me(budi)).Links; len(got) != 1 || got[0].ID != apitest.ID(3) {
		t.Fatalf("from Budi: %+v", got)
	}
}

func TestLookingInAllSpaces(t *testing.T) {
	p := newPair(t)
	p.Send(p.alya, p.space, 1, plain, "kyoto shared")
	own := p.Space(p.budi)
	p.Send(p.budi, own, 2, plain, "kyoto alone")
	citra := p.SignIn("Citra")
	secret := p.Space(citra)
	p.Send(citra, secret, 3, plain, "kyoto secret")

	found := func(token, path string) string {
		t.Helper()
		var got []string
		for _, l := range apitest.Read[links.Page](p.API, p.Want(p.Call("GET", path, token, ""), 200, "")).Links {
			got = append(got, l.SpaceID+" "+l.Notes[0].Text)
		}
		return strings.Join(got, ",")
	}
	if got := found(p.budi, "/links?q=kyoto"); got != own+" kyoto alone,"+p.space+" kyoto shared" {
		t.Fatalf("budi finds %s", got)
	}
	if got := found(p.alya, "/links"); got != p.space+" kyoto shared" {
		t.Fatalf("alya finds %s", got)
	}
	for _, link := range []string{p.space + "/links/" + apitest.ID(1), own + "/links/" + apitest.ID(2)} {
		p.Want(p.Call("PUT", "/spaces/"+link+"/saved", p.budi, ""), 200, "")
	}
	if got := found(p.budi, "/saved"); got != own+" kyoto alone,"+p.space+" kyoto shared" {
		t.Fatalf("budi saved %s", got)
	}
	// Nothing of a space stays in reach after leaving it.
	p.Want(p.Call("POST", "/spaces/"+p.space+"/leave", p.budi, ""), 204, "")
	if saved, all := found(p.budi, "/saved"), found(p.budi, "/links"); saved != own+" kyoto alone" || all != saved {
		t.Fatalf("after leaving: %s and %s", saved, all)
	}
	p.Want(p.Call("GET", "/links", "", ""), 401, "signed_out")
	p.Want(p.Call("GET", "/saved", "", ""), 401, "signed_out")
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

	p.Want(p.note(p.budi, 1, 11, "love this"), 200, "")
	told("note")
	p.Want(p.note(p.budi, 1, 11, "love this"), 200, "")
	p.Want(p.Call("PATCH", p.path("/"+apitest.ID(1)+"/notes/"+apitest.ID(11)), p.budi, `{"text":"love this!"}`), 200, "")
	told("") // corrections are no news
}

func TestAWriteThatWaitedWhileItsAuthorWasRemoved(t *testing.T) {
	p := newPair(t)
	p.Send(p.budi, p.space, 1, plain, "")
	p.Send(p.alya, p.space, 2, plain, "")
	p.Want(p.Call("POST", p.path("/"+apitest.ID(1)+"/tags"), p.alya, `{"name":"travel"}`), 200, "")
	tag := "/spaces/" + p.space + "/tags/" + p.link(p.alya, 1).Tags[0].ID
	writes := [][3]string{
		{"PATCH", "/spaces/" + p.space, `{"name":"Mine now"}`},
		{"POST", "/spaces/" + p.space + "/invite", ""},
		{"PATCH", tag, `{"name":"gone"}`},
		{"DELETE", tag, ""},
		{"DELETE", p.path("/" + apitest.ID(1)), ""},
		{"PUT", p.path("/" + apitest.ID(2) + "/seen"), ""},
		{"POST", p.path("/" + apitest.ID(2) + "/notes"), `{"id":"` + apitest.ID(11) + `","text":"x"}`},
	}

	// Another write has the space, and takes Budi out of it.
	tx, err := p.DB.Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.Exec(`UPDATE spaces SET changed_at = now() WHERE id = $1`, p.space); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(`UPDATE space_members SET left_at = now() WHERE space_id = $1 AND user_id = $2`, p.space, p.Me(p.budi)); err != nil {
		t.Fatal(err)
	}
	answers := make([]apitest.Response, len(writes))
	var wg sync.WaitGroup
	for i, w := range writes {
		wg.Go(func() { answers[i] = p.Call(w[0], w[1], p.budi, w[2]) })
	}
	// Asked outside the transaction, which would see the same answer every time.
	for waiting, tries := 0, 0; waiting < len(writes); tries++ {
		if tries > 500 {
			t.Fatal("the writes never waited")
		}
		time.Sleep(10 * time.Millisecond)
		if err := p.DB.QueryRow(`SELECT count(*) FROM pg_stat_activity
			WHERE datname = current_database() AND wait_event_type = 'Lock'`).Scan(&waiting); err != nil {
			t.Fatal(err)
		}
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	wg.Wait()
	for i, w := range writes {
		if answers[i].Status != 404 {
			t.Errorf("%s %s: got %d %s, want 404", w[0], w[1], answers[i].Status, answers[i].Raw)
		}
	}
	if tags := p.link(p.alya, 1).Tags; len(tags) != 1 || tags[0].Name != "travel" {
		t.Errorf("tags are %v", tags)
	}
}

func TestAnEmptyIDIsNotFound(t *testing.T) {
	p := newPair(t)
	p.Want(p.Call("POST", p.path("//notes"), p.budi, `{"id":"`+apitest.ID(11)+`","text":"x"}`), 404, "not_found")
	p.Want(p.Call("POST", p.path("//tags"), p.budi, `{"name":"x"}`), 404, "not_found")
	p.Want(p.Call("PUT", p.path("//seen"), p.budi, ""), 404, "not_found")
}
