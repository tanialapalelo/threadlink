package spaces_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"threadlink/api/internal/auth"
	"threadlink/api/internal/server"
	"threadlink/api/internal/spaces"
	"threadlink/api/internal/testdb"
)

var signingKey = []byte(strings.Repeat("k", 32))

type testAPI struct {
	t       *testing.T
	db      *sql.DB
	handler http.Handler
}

func newAPI(t *testing.T, o spaces.Options) *testAPI {
	t.Helper()
	conn := testdb.New(t)
	log := slog.New(slog.DiscardHandler)
	authService := auth.NewService(auth.NewRepository(conn), signingKey, nil)
	h := server.New(server.Deps{
		DB: conn, Log: log,
		Auth:   auth.NewHandler(authService, true, log),
		Routes: spaces.Routes(spaces.NewService(conn), auth.RequireUser(signingKey), o, log),
	})
	return &testAPI{t: t, db: conn, handler: h}
}

type response struct {
	status int
	raw    string
	body   struct {
		Error       string  `json:"error"`
		AccessToken string  `json:"access_token"`
		ID          string  `json:"id"`
		Name        *string `json:"name"`
		Closed      bool    `json:"closed"`
		InviterName string  `json:"inviter_name"`
		SpaceName   *string `json:"space_name"`
		SpaceID     *string `json:"space_id"`
		Members     []struct {
			Name     string    `json:"name"`
			You      bool      `json:"you"`
			JoinedAt time.Time `json:"joined_at"`
		} `json:"members"`
		Invite *struct {
			Code string `json:"code"`
		} `json:"invite"`
	}
}

// call sends one request. token and ip may be empty.
func (a *testAPI) call(method, path, token, body string, header ...string) response {
	a.t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	for i := 0; i+1 < len(header); i += 2 {
		req.Header.Set(header[i], header[i+1])
	}
	rec := httptest.NewRecorder()
	a.handler.ServeHTTP(rec, req)
	res := response{status: rec.Code}
	b, err := io.ReadAll(rec.Body)
	if err != nil {
		a.t.Fatal(err)
	}
	res.raw = string(b)
	if len(b) > 0 {
		if err := json.Unmarshal(b, &res.body); err != nil {
			a.t.Fatalf("%s %s: body %q: %v", method, path, b, err)
		}
	}
	return res
}

func (a *testAPI) expect(res response, status int, code string) response {
	a.t.Helper()
	if res.status != status || res.body.Error != code {
		a.t.Fatalf("got %d %s, want %d %q", res.status, res.raw, status, code)
	}
	return res
}

func (a *testAPI) signIn(name string) string {
	a.t.Helper()
	return a.expect(a.call("POST", "/auth/test-login", "", fmt.Sprintf(`{"name":%q}`, name)), 200, "").body.AccessToken
}

// create makes a space and returns its ID and invite code.
func (a *testAPI) create(token, name string) (string, string) {
	a.t.Helper()
	res := a.expect(a.call("POST", "/spaces", token, fmt.Sprintf(`{"name":%q}`, name)), 201, "")
	return res.body.ID, res.body.Invite.Code
}

func (a *testAPI) accept(token, code string) response {
	a.t.Helper()
	return a.call("POST", "/invites/"+code+"/accept", token, "")
}

func (a *testAPI) exec(query string, args ...any) {
	a.t.Helper()
	if _, err := a.db.ExecContext(context.Background(), query, args...); err != nil {
		a.t.Fatal(err)
	}
}

func TestCreateInviteAndJoin(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya, budi := a.signIn("Alya Putri"), a.signIn("Budi")

	if me := a.expect(a.call("GET", "/me", alya, ""), 200, ""); me.body.SpaceID != nil {
		t.Fatalf("a new person has a space: %s", me.raw)
	}
	id, code := a.create(alya, "  Weekend plans ")
	if !regexp.MustCompile(`^[A-HJKMNP-Z2-9]{6}$`).MatchString(code) {
		t.Fatalf("code %q", code)
	}

	// Anyone with the code sees who invites, without signing in.
	look := a.expect(a.call("GET", "/invites/"+strings.ToLower(code), "", ""), 200, "")
	if look.body.InviterName != "Alya" || look.body.SpaceName == nil || *look.body.SpaceName != "Weekend plans" {
		t.Fatalf("lookup: %s", look.raw)
	}

	joined := a.expect(a.accept(budi, code), 200, "")
	if joined.body.ID != id || len(joined.body.Members) != 2 || joined.body.Invite != nil {
		t.Fatalf("join: %s", joined.raw)
	}
	if me := a.expect(a.call("GET", "/me", budi, ""), 200, ""); me.body.SpaceID == nil || *me.body.SpaceID != id {
		t.Fatalf("me after joining: %s", me.raw)
	}
	got := a.expect(a.call("GET", "/spaces/"+id, alya, ""), 200, "")
	if !got.body.Members[0].You || got.body.Members[1].You || got.body.Members[1].Name != "Budi" {
		t.Fatalf("members: %s", got.raw)
	}
}

func TestSignedOutCannotUseSpaces(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	for _, c := range []struct{ method, path string }{
		{"GET", "/me"}, {"POST", "/spaces"}, {"POST", "/invites/ABC234/accept"},
		{"GET", "/spaces/00000000-0000-0000-0000-000000000000"},
	} {
		a.expect(a.call(c.method, c.path, "", ""), 401, "signed_out")
		a.expect(a.call(c.method, c.path, "not-a-token", ""), 401, "signed_out")
	}
}

func TestOnePersonOneSpaceAndNoThirdMember(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya, budi, citra := a.signIn("Alya"), a.signIn("Budi"), a.signIn("Citra")
	id, code := a.create(alya, "")
	a.expect(a.call("POST", "/spaces", alya, `{}`), 409, "already_in_space")
	a.expect(a.accept(budi, code), 200, "")

	a.expect(a.accept(citra, code), 404, "invalid_invite")
	a.expect(a.call("POST", "/spaces/"+id+"/invite", alya, ""), 409, "space_full")

	// Opening the invite of your own space just takes you to it.
	if res := a.expect(a.accept(budi, code), 200, ""); res.body.ID != id {
		t.Fatalf("got %s", res.raw)
	}
}

func TestEveryDeadCodeGetsTheSameAnswer(t *testing.T) {
	a := newAPI(t, spaces.Options{TrustProxy: true}) // an address per code, under the limit
	alya, budi, citra := a.signIn("Alya"), a.signIn("Budi"), a.signIn("Citra")

	id, replaced := a.create(alya, "")
	fresh := a.expect(a.call("POST", "/spaces/"+id+"/invite", alya, ""), 200, "").body.Invite.Code
	a.exec(`UPDATE invites SET expires_at = now() - interval '1 second' WHERE code = $1`, fresh)
	if got := a.expect(a.call("GET", "/spaces/"+id, alya, ""), 200, ""); got.body.Invite != nil {
		t.Fatalf("an expired code is shown: %s", got.raw)
	}
	_, used := a.create(budi, "")
	a.expect(a.accept(citra, used), 200, "")

	var answers []string
	dewi := a.signIn("Dewi")
	for i, code := range []string{"ZZZZZZ", "nonsense-code", fresh, replaced, used} {
		from := fmt.Sprintf("203.0.113.%d", i)
		res := a.expect(a.call("GET", "/invites/"+code, "", "", "X-Real-IP", from), 404, "invalid_invite")
		answers = append(answers, res.raw)
		a.expect(a.call("POST", "/invites/"+code+"/accept", dewi, "", "X-Real-IP", from), 404, "invalid_invite")
	}
	for _, answer := range answers {
		if answer != answers[0] {
			t.Fatalf("answers differ: %q and %q", answers[0], answer)
		}
	}
}

func TestInvitingEachOtherReplacesTheEmptySpace(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya, budi := a.signIn("Alya"), a.signIn("Budi")
	alyaSpace, alyaCode := a.create(alya, "")
	budiSpace, budiCode := a.create(budi, "")

	a.expect(a.accept(budi, alyaCode), 200, "")
	a.expect(a.call("GET", "/spaces/"+budiSpace, budi, ""), 404, "not_found")
	a.expect(a.call("GET", "/invites/"+budiCode, "", ""), 404, "invalid_invite")
	if me := a.expect(a.call("GET", "/me", budi, ""), 200, ""); *me.body.SpaceID != alyaSpace {
		t.Fatalf("me: %s", me.raw)
	}
}

func TestAcceptingEachOtherAtOnceLeavesOneSpace(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	for i := range 5 {
		alya, budi := a.signIn(fmt.Sprintf("Alya%d", i)), a.signIn(fmt.Sprintf("Budi%d", i))
		_, alyaCode := a.create(alya, "")
		_, budiCode := a.create(budi, "")

		var wg sync.WaitGroup
		var first, second response
		wg.Go(func() { first = a.accept(alya, budiCode) })
		wg.Go(func() { second = a.accept(budi, alyaCode) })
		wg.Wait()

		if statuses := [2]int{first.status, second.status}; statuses != [2]int{200, 404} && statuses != [2]int{404, 200} {
			t.Fatalf("got %d %s and %d %s", first.status, first.raw, second.status, second.raw)
		}
		one, two := a.call("GET", "/me", alya, ""), a.call("GET", "/me", budi, "")
		if one.body.SpaceID == nil || two.body.SpaceID == nil || *one.body.SpaceID != *two.body.SpaceID {
			t.Fatalf("not together: %s %s", one.raw, two.raw)
		}
	}
}

func TestSomeoneWithAPartnerCannotJoinAnother(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya, budi, citra := a.signIn("Alya"), a.signIn("Budi"), a.signIn("Citra")
	_, code := a.create(alya, "")
	a.expect(a.accept(budi, code), 200, "")
	_, citraCode := a.create(citra, "")

	a.expect(a.accept(budi, citraCode), 409, "already_in_space")
	a.expect(a.accept(alya, citraCode), 409, "already_in_space")
}

func TestSomeoneWhosePartnerLeftCannotBeMovedSilently(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya, budi, citra := a.signIn("Alya"), a.signIn("Budi"), a.signIn("Citra")
	id, code := a.create(alya, "")
	a.expect(a.accept(budi, code), 200, "")
	// Ticket 18 builds leaving; this is what it leaves behind.
	a.exec(`UPDATE space_members SET left_at = now() WHERE space_id = $1 AND slot = 2`, id)
	a.exec(`UPDATE spaces SET closed_at = now() WHERE id = $1`, id)
	_, citraCode := a.create(citra, "")

	a.expect(a.accept(alya, citraCode), 409, "already_in_space")
	a.expect(a.call("GET", "/spaces/"+id, alya, ""), 200, "")
	a.expect(a.call("GET", "/spaces/"+id, budi, ""), 404, "not_found")
}

// Replacing a lone space deletes it. Once links exist, a space that holds any
// must not be replaced, so this fails until replaceable() looks at them.
func TestReplacingKnowsAboutLinks(t *testing.T) {
	var exists bool
	err := testdb.New(t).QueryRowContext(context.Background(), `SELECT to_regclass('public.links') IS NOT NULL`).Scan(&exists)
	if err != nil {
		t.Fatal(err)
	}
	if exists {
		t.Fatal("there is a links table now: make replaceable() refuse a space with links, test it, and delete this test")
	}
}

func TestRename(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya := a.signIn("Alya")
	id, _ := a.create(alya, "")
	if res := a.expect(a.call("PATCH", "/spaces/"+id, alya, `{"name":"Us"}`), 200, ""); *res.body.Name != "Us" {
		t.Fatalf("got %s", res.raw)
	}
	if res := a.expect(a.call("PATCH", "/spaces/"+id, alya, `{"name":"  "}`), 200, ""); res.body.Name != nil {
		t.Fatalf("got %s", res.raw)
	}
	for _, body := range []string{
		fmt.Sprintf(`{"name":%q}`, strings.Repeat("é", 61)), `{"name":"a\nb"}`, `{}`, `nope`,
	} {
		a.expect(a.call("PATCH", "/spaces/"+id, alya, body), 400, "bad_request")
	}
}

// Every route under /spaces/{spaceID} is taken from the router itself, so a
// route added later is covered without anyone remembering to.
func TestEverySpaceRouteHidesAndCloses(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya, outsider := a.signIn("Alya"), a.signIn("Outsider")
	id, _ := a.create(alya, "")
	a.create(outsider, "")

	routes, ok := a.handler.(chi.Routes)
	if !ok {
		t.Fatal("the handler does not list its routes")
	}
	checked := 0
	err := chi.Walk(routes, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		if !strings.Contains(route, "{spaceID}") {
			return nil
		}
		checked++
		path := func(spaceID string) string {
			p := strings.ReplaceAll(strings.TrimSuffix(route, "/"), "{spaceID}", spaceID)
			// Any other parameter gets an ID that names nothing.
			return regexp.MustCompile(`\{[^}]+\}`).ReplaceAllString(p, "00000000-0000-0000-0000-000000000000")
		}
		real := a.expect(a.call(method, path(id), outsider, `{}`), 404, "not_found")
		for _, other := range []string{"00000000-0000-0000-0000-000000000000", "not-an-id"} {
			if res := a.call(method, path(other), outsider, `{}`); res.raw != real.raw || res.status != 404 {
				t.Errorf("%s %s: a space that exists answers %q, one that doesn't %d %q", method, route, real.raw, res.status, res.raw)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if checked < 3 {
		t.Fatalf("only %d space routes found", checked)
	}

	a.exec(`UPDATE spaces SET closed_at = now() WHERE id = $1`, id)
	err = chi.Walk(routes, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		if !strings.Contains(route, "{spaceID}") {
			return nil
		}
		path := strings.ReplaceAll(strings.TrimSuffix(route, "/"), "{spaceID}", id)
		res := a.call(method, path, alya, `{"name":"x"}`)
		if method == http.MethodGet {
			a.expect(res, 200, "")
			return nil
		}
		// Deleting your own notes and links, and leaving, will be the
		// exceptions. List them here when they exist.
		a.expect(res, 409, "space_closed")
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if got := a.expect(a.call("GET", "/spaces/"+id, alya, ""), 200, ""); !got.body.Closed || got.body.Invite != nil {
		t.Fatalf("closed space: %s", got.raw)
	}
}

func TestInviteLookupsAreLimitedPerAddress(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	for range 10 {
		a.expect(a.call("GET", "/invites/ZZZZZZ", "", ""), 404, "invalid_invite")
	}
	a.expect(a.call("GET", "/invites/ZZZZZZ", "", ""), 429, "too_many_tries")
	// Accepting is a guess too.
	a.expect(a.accept(a.signIn("Alya"), "ZZZZZZ"), 429, "too_many_tries")
	// A header anyone can write does not reset the count.
	a.expect(a.call("GET", "/invites/ZZZZZZ", "", "", "X-Real-IP", "203.0.113.9"), 429, "too_many_tries")
}

func TestBehindAProxyEachAddressHasItsOwnLimit(t *testing.T) {
	a := newAPI(t, spaces.Options{TrustProxy: true})
	for range 10 {
		a.expect(a.call("GET", "/invites/ZZZZZZ", "", "", "X-Real-IP", "203.0.113.1"), 404, "invalid_invite")
	}
	a.expect(a.call("GET", "/invites/ZZZZZZ", "", "", "X-Real-IP", "203.0.113.1"), 429, "too_many_tries")
	a.expect(a.call("GET", "/invites/ZZZZZZ", "", "", "X-Real-IP", "203.0.113.2"), 404, "invalid_invite")
}

// A code that could never have been made gets the same answer as any other,
// without reaching the database.
func TestMalformedCodesAreJustInvalid(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya := a.signIn("Alya")
	for _, code := range []string{"%00", "ABC%00DE", "%FF%FF%FF%FF%FF%FF"} {
		a.expect(a.call("GET", "/invites/"+code, "", ""), 404, "invalid_invite")
		a.expect(a.accept(alya, code), 404, "invalid_invite")
	}
}

// A closed space can still have a live code, and can have had one member only.
func TestAClosedSpaceCannotBeJoinedOrReplaced(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya, budi := a.signIn("Alya"), a.signIn("Budi")
	id, code := a.create(alya, "")
	a.exec(`UPDATE spaces SET closed_at = now() WHERE id = $1`, id)
	_, budiCode := a.create(budi, "")

	a.expect(a.call("GET", "/invites/"+code, "", ""), 404, "invalid_invite")
	a.expect(a.accept(a.signIn("Citra"), code), 404, "invalid_invite")
	a.expect(a.accept(alya, budiCode), 409, "already_in_space")
	a.expect(a.call("GET", "/spaces/"+id, alya, ""), 200, "")
}

// Nothing in the database keeps a person to one space, so the lock must.
func TestCreatingTwiceAtOnceMakesOneSpace(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	for i := range 5 {
		token := a.signIn(fmt.Sprintf("Alya%d", i))
		var wg sync.WaitGroup
		results := make([]response, 6)
		for n := range results {
			wg.Go(func() { results[n] = a.call("POST", "/spaces", token, `{}`) })
		}
		wg.Wait()

		made := 0
		for _, res := range results {
			if res.status == 201 {
				made++
				continue
			}
			a.expect(res, 409, "already_in_space")
		}
		if made != 1 {
			t.Fatalf("%d spaces made", made)
		}
	}
}

// One connection usually has a whole /64 of IPv6 addresses to pick from.
func TestIPv6IsLimitedByNetwork(t *testing.T) {
	a := newAPI(t, spaces.Options{TrustProxy: true})
	for i := range 10 {
		a.expect(a.call("GET", "/invites/ZZZZZZ", "", "", "X-Real-IP", fmt.Sprintf("2001:db8:1:2::%x", i+1)), 404, "invalid_invite")
	}
	a.expect(a.call("GET", "/invites/ZZZZZZ", "", "", "X-Real-IP", "2001:db8:1:2:ffff::1"), 429, "too_many_tries")
	a.expect(a.call("GET", "/invites/ZZZZZZ", "", "", "X-Real-IP", "2001:db8:1:3::1"), 404, "invalid_invite")
}

func TestMembersSayWhenTheyJoined(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya, budi := a.signIn("Alya"), a.signIn("Budi")
	id, code := a.create(alya, "")
	a.expect(a.accept(budi, code), 200, "")
	a.exec(`UPDATE space_members SET joined_at = '2026-11-03T10:00:00Z' WHERE space_id = $1 AND slot = 1`, id)

	got := a.expect(a.call("GET", "/spaces/"+id, alya, ""), 200, "")
	want := time.Date(2026, 11, 3, 10, 0, 0, 0, time.UTC)
	if joined := got.body.Members[0].JoinedAt; !joined.Equal(want) {
		t.Fatalf("first member joined %v, want %v: %s", joined, want, got.raw)
	}
	if joined := got.body.Members[1].JoinedAt; time.Since(joined) > time.Minute {
		t.Fatalf("second member joined %v, want now: %s", joined, got.raw)
	}
}
