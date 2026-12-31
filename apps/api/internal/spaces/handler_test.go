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
		Error       string           `json:"error"`
		AccessToken string           `json:"access_token"`
		ID          string           `json:"id"`
		Name        string           `json:"name"`
		InviterName string           `json:"inviter_name"`
		SpaceName   string           `json:"space_name"`
		Spaces      []spaces.Summary `json:"spaces"`
		// A list in a space, and a number in a preview.
		Members json.RawMessage `json:"members"`
		Invite  *struct {
			Code string `json:"code"`
		} `json:"invite"`
	}
}

func (r response) members(t *testing.T) []spaces.Member {
	t.Helper()
	var m []spaces.Member
	if err := json.Unmarshal(r.body.Members, &m); err != nil {
		t.Fatalf("members in %s: %v", r.raw, err)
	}
	return m
}

func (r response) names(t *testing.T) string {
	t.Helper()
	var names []string
	for _, m := range r.members(t) {
		names = append(names, m.Name)
	}
	return strings.Join(names, ",")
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

	if me := a.expect(a.call("GET", "/me", alya, ""), 200, ""); len(me.body.Spaces) != 0 {
		t.Fatalf("a new person has a space: %s", me.raw)
	}
	id, code := a.create(alya, "  Weekend plans ")
	if !regexp.MustCompile(`^[A-HJKMNP-Z2-9]{8}$`).MatchString(code) {
		t.Fatalf("code %q", code)
	}

	// Anyone with the code sees who invites, without signing in.
	look := a.expect(a.call("GET", "/invites/"+strings.ToLower(code), "", ""), 200, "")
	if look.body.InviterName != "Alya" || look.body.SpaceName != "Weekend plans" || string(look.body.Members) != "1" {
		t.Fatalf("lookup: %s", look.raw)
	}

	joined := a.expect(a.accept(budi, code), 200, "")
	if joined.body.ID != id || joined.names(t) != "Alya Putri,Budi" || joined.body.Invite == nil {
		t.Fatalf("join: %s", joined.raw)
	}
	if me := a.expect(a.call("GET", "/me", budi, ""), 200, ""); len(me.body.Spaces) != 1 || me.body.Spaces[0] != (spaces.Summary{ID: id, Name: "Weekend plans", Members: 2}) {
		t.Fatalf("me after joining: %s", me.raw)
	}
	got := a.expect(a.call("GET", "/spaces/"+id, alya, ""), 200, "")
	if m := got.members(t); !m[0].You || !m[0].Owner || m[1].You || m[1].Owner || m[1].Name != "Budi" {
		t.Fatalf("members: %s", got.raw)
	}
}

func TestSignedOutCannotUseSpaces(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	for _, c := range []struct{ method, path string }{
		{"GET", "/me"}, {"POST", "/spaces"}, {"POST", "/invites/ABCD2345/accept"},
		{"GET", "/spaces/00000000-0000-0000-0000-000000000000"},
	} {
		a.expect(a.call(c.method, c.path, "", ""), 401, "signed_out")
		a.expect(a.call(c.method, c.path, "not-a-token", ""), 401, "signed_out")
	}
}

func TestOneCodeLetsAGroupIn(t *testing.T) {
	a := newAPI(t, spaces.Options{TrustProxy: true})
	alya := a.signIn("Alya")
	id, code := a.create(alya, "Family")
	for i := range 19 {
		res := a.call("POST", "/invites/"+code+"/accept", a.signIn(fmt.Sprint("Person", i)), "", "X-Real-IP", fmt.Sprintf("203.0.113.%d", i))
		a.expect(res, 200, "")
	}
	late := a.signIn("Late")
	a.expect(a.call("GET", "/invites/"+code, "", ""), 404, "invalid_invite")
	a.expect(a.accept(late, code), 404, "invalid_invite")
	a.expect(a.call("POST", "/spaces/"+id+"/invite", alya, ""), 409, "space_full")

	// Somebody who leaves makes room, and the last one in takes it.
	a.expect(a.call("POST", "/spaces/"+id+"/leave", a.signIn("Person3"), ""), 204, "")
	if got := a.expect(a.accept(late, code), 200, "").members(t); len(got) != 20 || got[19].Name != "Late" {
		t.Fatalf("got %+v", got)
	}
}

func TestTheLastPlaceGoesToOnePerson(t *testing.T) {
	a := newAPI(t, spaces.Options{TrustProxy: true})
	id, code := a.create(a.signIn("Alya"), "Family")
	for i := range 18 {
		a.expect(a.call("POST", "/invites/"+code+"/accept", a.signIn(fmt.Sprint("Person", i)), "", "X-Real-IP", fmt.Sprintf("203.0.113.%d", i)), 200, "")
	}
	tokens := make([]string, 5)
	for i := range tokens {
		tokens[i] = a.signIn(fmt.Sprint("Late", i))
	}
	var wg sync.WaitGroup
	statuses := make([]int, len(tokens))
	for i, token := range tokens {
		wg.Go(func() { statuses[i] = a.accept(token, code).status })
	}
	wg.Wait()
	in := 0
	for _, status := range statuses {
		if status == 200 {
			in++
		} else if status != 404 {
			t.Errorf("got %d", status)
		}
	}
	var members int
	if err := a.db.QueryRow(`SELECT count(*) FROM space_members WHERE space_id = $1 AND left_at IS NULL`, id).Scan(&members); err != nil {
		t.Fatal(err)
	}
	if in != 1 || members != 20 {
		t.Fatalf("%d got in, %d members", in, members)
	}
}

func TestSeveralSpaces(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya, budi := a.signIn("Alya"), a.signIn("Budi")
	family, code := a.create(alya, "Family")
	work, _ := a.create(alya, "Work")
	own, _ := a.create(budi, "Mine")
	a.expect(a.accept(budi, code), 200, "")

	// Opening the invite of a space you are in just takes you to it.
	if res := a.expect(a.accept(budi, code), 200, ""); res.body.ID != family || len(res.members(t)) != 2 {
		t.Fatalf("got %s", res.raw)
	}
	ids := func(token string) string {
		var ids []string
		for _, s := range a.expect(a.call("GET", "/me", token, ""), 200, "").body.Spaces {
			ids = append(ids, s.ID)
		}
		return strings.Join(ids, ",")
	}
	if got := ids(alya); got != family+","+work {
		t.Fatalf("alya: %s", got)
	}
	if got := ids(budi); got != own+","+family {
		t.Fatalf("budi: %s", got)
	}
	a.expect(a.call("GET", "/spaces/"+work, budi, ""), 404, "not_found")
}

// Nothing in the database limits this, so the lock must.
func TestAtMostTwentySpaces(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya := a.signIn("Alya")
	for i := range 18 {
		a.create(alya, fmt.Sprint("Space ", i))
	}
	_, code := a.create(a.signIn("Budi"), "Budi's")
	var wg sync.WaitGroup
	results := make([]response, 6)
	for n := range results {
		wg.Go(func() { results[n] = a.call("POST", "/spaces", alya, `{"name":"More"}`) })
	}
	wg.Wait()
	made := 0
	for _, res := range results {
		if res.status == 201 {
			made++
			continue
		}
		a.expect(res, 409, "too_many_spaces")
	}
	if made != 2 {
		t.Fatalf("%d spaces made", made)
	}
	a.expect(a.accept(alya, code), 409, "too_many_spaces")
}

func TestOnlyTheOwnerDecidesWhoIsIn(t *testing.T) {
	a := newAPI(t, spaces.Options{TrustProxy: true})
	alya, budi, citra := a.signIn("Alya"), a.signIn("Budi"), a.signIn("Citra")
	id, code := a.create(alya, "Team")
	a.expect(a.accept(budi, code), 200, "")
	members := a.expect(a.accept(citra, code), 200, "").members(t)
	path := "/spaces/" + id
	remove := func(m spaces.Member) string { return path + "/members/" + m.ID }

	for _, c := range [][2]string{{"POST", path + "/invite"}, {"DELETE", path + "/invite"}, {"DELETE", remove(members[0])}, {"DELETE", remove(members[2])}} {
		a.expect(a.call(c[0], c[1], budi, ""), 403, "not_owner")
	}
	a.expect(a.call("DELETE", remove(members[0]), alya, ""), 400, "bad_request") // that is leaving
	a.expect(a.call("DELETE", path+"/members/x", alya, ""), 404, "not_found")
	a.expect(a.call("DELETE", path+"/members/00000000-0000-0000-0000-000000000000", alya, ""), 404, "not_found")

	// Budi is out, and the code Budi knows is no way back.
	res := a.expect(a.call("DELETE", remove(members[1]), alya, ""), 200, "")
	if res.names(t) != "Alya,Citra" || res.body.Invite != nil {
		t.Fatalf("got %s", res.raw)
	}
	a.expect(a.call("DELETE", remove(members[1]), alya, ""), 404, "not_found")
	a.expect(a.call("GET", path, budi, ""), 404, "not_found")
	a.expect(a.accept(budi, code), 404, "invalid_invite")

	fresh := a.expect(a.call("POST", path+"/invite", alya, ""), 200, "").body.Invite.Code
	if res := a.expect(a.call("DELETE", path+"/invite", alya, ""), 200, ""); res.body.Invite != nil {
		t.Fatalf("got %s", res.raw)
	}
	a.expect(a.accept(budi, fresh), 404, "invalid_invite")

	// Invited again, Budi comes last. When Alya leaves, Citra decides.
	fresh = a.expect(a.call("POST", path+"/invite", alya, ""), 200, "").body.Invite.Code
	a.expect(a.accept(budi, fresh), 200, "")
	a.expect(a.call("POST", path+"/leave", alya, ""), 204, "")
	if m := a.expect(a.call("GET", path, budi, ""), 200, "").members(t); m[0].Name != "Citra" || !m[0].Owner || m[1].Owner {
		t.Fatalf("got %+v", m)
	}
	a.expect(a.call("POST", path+"/invite", budi, ""), 403, "not_owner")
	a.expect(a.call("POST", path+"/invite", citra, ""), 200, "")
}

func TestEveryDeadCodeGetsTheSameAnswer(t *testing.T) {
	a := newAPI(t, spaces.Options{TrustProxy: true}) // an address per code, under the limit
	alya, budi, citra := a.signIn("Alya"), a.signIn("Budi"), a.signIn("Citra")

	id, replaced := a.create(alya, "One")
	fresh := a.expect(a.call("POST", "/spaces/"+id+"/invite", alya, ""), 200, "").body.Invite.Code
	a.exec(`UPDATE invites SET expires_at = now() - interval '1 second' WHERE code = $1`, fresh)
	if got := a.expect(a.call("GET", "/spaces/"+id, alya, ""), 200, ""); got.body.Invite != nil {
		t.Fatalf("an expired code is shown: %s", got.raw)
	}
	other, ended := a.create(budi, "Two")
	a.expect(a.call("DELETE", "/spaces/"+other+"/invite", budi, ""), 200, "")
	gone, empty := a.create(citra, "Three")
	a.expect(a.call("POST", "/spaces/"+gone+"/leave", citra, ""), 204, "")

	var answers []string
	dewi := a.signIn("Dewi")
	for i, code := range []string{"ZZZZZZZZ", "nonsense-code", fresh, replaced, ended, empty} {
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

func TestRename(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya := a.signIn("Alya")
	id, _ := a.create(alya, "One")
	if res := a.expect(a.call("PATCH", "/spaces/"+id, alya, `{"name":"Us"}`), 200, ""); res.body.Name != "Us" {
		t.Fatalf("got %s", res.raw)
	}
	for _, body := range []string{
		fmt.Sprintf(`{"name":%q}`, strings.Repeat("é", 61)), `{"name":"a\nb"}`, `{"name":"  "}`, `{"name":"\u200b"}`, `{}`, `nope`,
	} {
		a.expect(a.call("PATCH", "/spaces/"+id, alya, body), 400, "bad_request")
		a.expect(a.call("POST", "/spaces", alya, body), 400, "bad_request")
	}
}

func TestInviteLookupsAreLimitedPerAddress(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	for range 10 {
		a.expect(a.call("GET", "/invites/ZZZZZZZZ", "", ""), 404, "invalid_invite")
	}
	a.expect(a.call("GET", "/invites/ZZZZZZZZ", "", ""), 429, "too_many_tries")
	// Accepting is a guess too.
	a.expect(a.accept(a.signIn("Alya"), "ZZZZZZZZ"), 429, "too_many_tries")
	// A header anyone can write does not reset the count.
	a.expect(a.call("GET", "/invites/ZZZZZZZZ", "", "", "X-Real-IP", "203.0.113.9"), 429, "too_many_tries")
}

func TestBehindAProxyEachAddressHasItsOwnLimit(t *testing.T) {
	a := newAPI(t, spaces.Options{TrustProxy: true})
	for range 10 {
		a.expect(a.call("GET", "/invites/ZZZZZZZZ", "", "", "X-Real-IP", "203.0.113.1"), 404, "invalid_invite")
	}
	a.expect(a.call("GET", "/invites/ZZZZZZZZ", "", "", "X-Real-IP", "203.0.113.1"), 429, "too_many_tries")
	a.expect(a.call("GET", "/invites/ZZZZZZZZ", "", "", "X-Real-IP", "203.0.113.2"), 404, "invalid_invite")
}

// A code that could never have been made gets the same answer as any other,
// without reaching the database.
func TestMalformedCodesAreJustInvalid(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya := a.signIn("Alya")
	for _, code := range []string{"%00", "ABC%00DEFG", "%FF%FF%FF%FF%FF%FF%FF%FF", "ABC234"} {
		a.expect(a.call("GET", "/invites/"+code, "", ""), 404, "invalid_invite")
		a.expect(a.accept(alya, code), 404, "invalid_invite")
	}
}

// One connection usually has a whole /64 of IPv6 addresses to pick from.
func TestIPv6IsLimitedByNetwork(t *testing.T) {
	a := newAPI(t, spaces.Options{TrustProxy: true})
	for i := range 10 {
		a.expect(a.call("GET", "/invites/ZZZZZZZZ", "", "", "X-Real-IP", fmt.Sprintf("2001:db8:1:2::%x", i+1)), 404, "invalid_invite")
	}
	a.expect(a.call("GET", "/invites/ZZZZZZZZ", "", "", "X-Real-IP", "2001:db8:1:2:ffff::1"), 429, "too_many_tries")
	a.expect(a.call("GET", "/invites/ZZZZZZZZ", "", "", "X-Real-IP", "2001:db8:1:3::1"), 404, "invalid_invite")
}

func TestMembersSayWhenTheyJoined(t *testing.T) {
	a := newAPI(t, spaces.Options{})
	alya, budi := a.signIn("Alya"), a.signIn("Budi")
	id, code := a.create(alya, "One")
	a.expect(a.accept(budi, code), 200, "")
	a.exec(`UPDATE space_members SET joined_at = '2026-11-03T10:00:00Z' WHERE space_id = $1 AND slot = 1`, id)

	got := a.expect(a.call("GET", "/spaces/"+id, alya, ""), 200, "")
	want := time.Date(2026, 11, 3, 10, 0, 0, 0, time.UTC)
	if joined := got.members(t)[0].JoinedAt; !joined.Equal(want) {
		t.Fatalf("first member joined %v, want %v: %s", joined, want, got.raw)
	}
	if joined := got.members(t)[1].JoinedAt; time.Since(joined) > time.Minute {
		t.Fatalf("second member joined %v, want now: %s", joined, got.raw)
	}
}

// A server can have a whole /48, and guess from all its networks at once.
func TestGuessesFromAWideIPv6NetworkAreLimited(t *testing.T) {
	a := newAPI(t, spaces.Options{TrustProxy: true})
	for i := range 100 {
		a.expect(a.call("GET", "/invites/ZZZZZZZZ", "", "", "X-Real-IP", fmt.Sprintf("2001:db8:1:%x::1", i)), 404, "invalid_invite")
	}
	a.expect(a.call("GET", "/invites/ZZZZZZZZ", "", "", "X-Real-IP", "2001:db8:1:ffff::1"), 429, "too_many_tries")
	a.expect(a.call("GET", "/invites/ZZZZZZZZ", "", "", "X-Real-IP", "2001:db8:2::1"), 404, "invalid_invite")
}
