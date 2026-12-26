package notifications

import (
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"threadlink/api/internal/auth"
	"threadlink/api/internal/server"
	"threadlink/api/internal/testdb"
)

func newKey(t *testing.T) *ecdh.PrivateKey {
	t.Helper()
	k, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return k
}

func encode(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

// pushServices stands in for the browsers' push services: it answers by path
// and remembers what was sent.
type pushServices struct {
	mu     sync.Mutex
	status map[string]int
	sent   []string
}

func (p *pushServices) RoundTrip(r *http.Request) (*http.Response, error) {
	body, _ := io.ReadAll(r.Body)
	// The message is encrypted for the browser.
	if len(body) < 100 || strings.Contains(string(body), "Pixar") || !strings.HasPrefix(r.Header.Get("Authorization"), "vapid t=") {
		return &http.Response{StatusCode: 400, Body: http.NoBody}, nil
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.sent = append(p.sent, r.URL.Path)
	status := p.status[r.URL.Path]
	if status == 0 {
		status = 201
	}
	return &http.Response{StatusCode: status, Body: http.NoBody}, nil
}

type fixture struct {
	t          *testing.T
	db         *sql.DB
	svc        *Service
	push       *pushServices
	maya, ardi string
	event      Event
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	from, err := ParseIdentity(encode(newKey(t).Bytes()), "https://threadlink.example")
	if err != nil {
		t.Fatal(err)
	}
	f := &fixture{t: t, db: testdb.New(t), push: &pushServices{status: map[string]int{}}}
	f.svc = NewService(f.db, from, &http.Client{Transport: f.push}, slog.New(slog.DiscardHandler))
	id := func(query string, args ...any) string {
		var id string
		if err := f.db.QueryRow(query+` RETURNING id`, args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	f.maya = id(`INSERT INTO users (test_name, email, name) VALUES ('maya', '', 'Maya Putri')`)
	f.ardi = id(`INSERT INTO users (test_name, email, name) VALUES ('ardi', '', 'Ardi')`)
	space := id(`INSERT INTO spaces DEFAULT VALUES`)
	f.exec(`INSERT INTO space_members (space_id, user_id, slot) VALUES ($1, $2, 1), ($1, $3, 2)`, space, f.maya, f.ardi)
	link := id(`INSERT INTO links (id, space_id, sender_id, url, title, domain, type, preview_pending)
	            VALUES (gen_random_uuid(), $1, $2, 'https://youtu.be/1', 'How Pixar works', 'youtu.be', 'video', false)`, space, f.maya)
	f.event = Event{About: NewLink, SpaceID: space, LinkID: link, ActorID: f.maya}
	return f
}

func (f *fixture) exec(query string, args ...any) {
	f.t.Helper()
	if _, err := f.db.Exec(query, args...); err != nil {
		f.t.Fatal(err)
	}
}

func (f *fixture) note(author string) {
	f.t.Helper()
	f.exec(`INSERT INTO notes (link_id, author_id, text) VALUES ($1, $2, 'hi')`, f.event.LinkID, author)
}

func (f *fixture) addDevice(user, path string) {
	f.t.Helper()
	err := f.svc.AddDevice(context.Background(), user, "https://fcm.googleapis.com"+path, encode(newKey(f.t).PublicKey().Bytes()), encode(make([]byte, 16)))
	if err != nil {
		f.t.Fatal(err)
	}
}

// notify returns the devices that were reached.
func (f *fixture) notify(e Event) (string, error) {
	f.t.Helper()
	f.push.sent = nil
	payload, err := json.Marshal(e)
	if err != nil {
		f.t.Fatal(err)
	}
	err = f.svc.Notify(context.Background(), payload, false)
	slices.Sort(f.push.sent) // they go out together
	return strings.Join(f.push.sent, ","), err
}

func (f *fixture) want(e Event, devices string) {
	f.t.Helper()
	if got, err := f.notify(e); err != nil || got != devices {
		f.t.Fatalf("got %q and %v, want %q", got, err, devices)
	}
}

func TestOnlyTheOtherPersonIsTold(t *testing.T) {
	f := newFixture(t)
	f.addDevice(f.maya, "/maya")
	f.addDevice(f.ardi, "/ardi")
	f.want(f.event, "/ardi")

	reply := f.event
	reply.About, reply.ActorID = NewNote, f.ardi
	f.want(reply, "") // written and taken back at once
	f.note(f.ardi)
	f.want(reply, "/maya")

	// Once Ardi has left, nobody writes to him.
	f.exec(`UPDATE space_members SET left_at = now() WHERE user_id = $1`, f.ardi)
	f.want(f.event, "")
}

func TestSettingsAreRespected(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	f.addDevice(f.ardi, "/ardi")
	note := f.event
	note.About = NewNote
	f.note(f.maya)
	set := Settings{Links: false, Notes: true, QuietFrom: "22:00", QuietUntil: "07:00", Timezone: "Asia/Jakarta"}
	if _, err := f.svc.Change(ctx, f.ardi, set); err != nil {
		t.Fatal(err)
	}
	f.want(f.event, "")
	f.want(note, "/ardi")

	set.Links, set.Quiet = true, true
	if got, err := f.svc.Change(ctx, f.ardi, set); err != nil || got.Settings != set || got.PublicKey == "" {
		t.Fatalf("got %+v %v", got, err)
	}
	f.svc.now = func() time.Time { return time.Date(2026, 12, 20, 16, 0, 0, 0, time.UTC) } // 23:00 in Jakarta
	f.want(f.event, "")
	f.svc.now = func() time.Time { return time.Date(2026, 12, 20, 23, 0, 0, 0, time.UTC) } // 06:00 in Jakarta
	f.want(f.event, "")
	f.svc.now = func() time.Time { return time.Date(2026, 12, 20, 0, 0, 0, 0, time.UTC) } // 07:00 in Jakarta
	f.want(f.event, "/ardi")
}

func TestQuietHours(t *testing.T) {
	for _, c := range []struct {
		from, until, now string
		quiet            bool
	}{
		{"22:00", "07:00", "21:59", false}, {"22:00", "07:00", "22:00", true}, {"22:00", "07:00", "00:00", true},
		{"22:00", "07:00", "06:59", true}, {"22:00", "07:00", "07:00", false},
		{"13:00", "14:00", "13:30", true}, {"13:00", "14:00", "14:00", false}, {"13:00", "13:00", "13:00", false},
	} {
		at, err := time.Parse(clock, c.now)
		if err != nil {
			t.Fatal(err)
		}
		s := Settings{Quiet: true, QuietFrom: c.from, QuietUntil: c.until, Timezone: "UTC"}
		if s.isQuiet(at) != c.quiet {
			t.Errorf("%s in %s-%s: want %v", c.now, c.from, c.until, c.quiet)
		}
	}
}

func TestDevices(t *testing.T) {
	f := newFixture(t)
	f.addDevice(f.ardi, "/old")
	f.addDevice(f.ardi, "/new")
	f.push.status["/old"] = 410
	f.want(f.event, "/new,/old")
	f.want(f.event, "/new") // the one that is gone was forgotten

	// Tried again only when nobody got it.
	f.push.status["/new"] = 503
	if _, err := f.notify(f.event); err == nil {
		t.Fatal("no device was reached, and the job counts as done")
	}
	f.addDevice(f.ardi, "/other")
	if _, err := f.notify(f.event); err != nil {
		t.Fatalf("one device was reached: %v", err)
	}

	// A refusal for good is not repeated.
	f.push.status["/new"], f.push.status["/other"] = 403, 403
	if _, err := f.notify(f.event); err != nil {
		t.Fatalf("refused for good: %v", err)
	}
	f.push.status["/other"] = 0

	// A browser belongs to whoever signed in last.
	f.addDevice(f.maya, "/other")
	f.push.status["/new"] = 0
	f.want(f.event, "/new")

	// Nobody can remove somebody else's.
	if err := f.svc.RemoveDevice(context.Background(), f.maya, "https://fcm.googleapis.com/new"); err != nil {
		t.Fatal(err)
	}
	f.want(f.event, "/new")
	if err := f.svc.RemoveDevice(context.Background(), f.ardi, "https://fcm.googleapis.com/new"); err != nil {
		t.Fatal(err)
	}
	f.want(f.event, "")

	for i := range maxDevices + 3 {
		f.addDevice(f.ardi, "/"+string(rune('a'+i)))
	}
	if got, _ := f.notify(f.event); strings.Count(got, "/") != maxDevices || strings.Contains(got, "/a") {
		t.Fatalf("got %s, want the newest %d", got, maxDevices)
	}
}

func TestTheMessage(t *testing.T) {
	e := Event{About: NewLink, LinkID: "1"}
	to := recipient{actorName: "Maya Putri", title: "How Pixar works"}
	if got, want := to.message(e), (Message{"Maya sent a link", "How Pixar works", "/feed/1", "link-1"}); got != want {
		t.Errorf("got %+v, want %+v", got, want)
	}
	e.About = NewNote
	if got := to.message(e).Title; got != "Maya added a note" {
		t.Errorf("got %s", got)
	}
}

func TestIdentity(t *testing.T) {
	good := encode(newKey(t).Bytes())
	if _, err := ParseIdentity(good, "someone@example.com"); err != nil {
		t.Error(err)
	}
	for _, c := range [][2]string{{"", "https://a.example"}, {"short", "https://a.example"}, {"!!", "https://a.example"}, {good, ""}} {
		if _, err := ParseIdentity(c[0], c[1]); err == nil {
			t.Errorf("%q was accepted", c)
		} else if strings.Contains(err.Error(), good) {
			t.Error("the error shows the private half")
		}
	}
}

func TestRoutes(t *testing.T) {
	f := newFixture(t)
	secret := []byte(strings.Repeat("k", 32))
	log := slog.New(slog.DiscardHandler)
	h := server.New(server.Deps{DB: f.db, Log: log, Routes: Routes(f.svc, auth.RequireUser(secret), log)})
	call := func(person, method, path, body string) (int, string) {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		if person != "" {
			token, err := auth.IssueAccessToken(person, secret, auth.AccessTokenTTL)
			if err != nil {
				t.Fatal(err)
			}
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code, rec.Body.String()
	}

	for _, route := range [][2]string{{"GET", "/notifications"}, {"PUT", "/notifications"}, {"POST", "/notifications/devices"}, {"POST", "/notifications/devices/remove"}} {
		if status, _ := call("", route[0], route[1], `{}`); status != 401 {
			t.Errorf("%v signed out: got %d", route, status)
		}
	}
	status, body := call(f.ardi, "GET", "/notifications", "")
	if status != 200 || !strings.Contains(body, `"links":true,"notes":true,"quiet":false,"quiet_from":"22:00","quiet_until":"07:00"`) {
		t.Fatalf("defaults: %d %s", status, body)
	}
	for _, bad := range []string{
		`nope`, `{}`,
		`{"quiet_from":"25:00","quiet_until":"07:00","timezone":"UTC"}`,
		`{"quiet_from":"7:00","quiet_until":"07:00","timezone":"UTC"}`,
		`{"quiet_from":"22:00","quiet_until":"07:00","timezone":"Local"}`,
		`{"quiet_from":"22:00","quiet_until":"07:00","timezone":"../../etc/passwd"}`,
	} {
		if status, _ := call(f.ardi, "PUT", "/notifications", bad); status != 400 {
			t.Errorf("%s: got %d", bad, status)
		}
	}

	point, auth16 := encode(newKey(t).PublicKey().Bytes()), encode(make([]byte, 16))
	subscription := func(endpoint, p256dh, auth string) string {
		b, _ := json.Marshal(map[string]any{"endpoint": endpoint, "keys": map[string]string{"p256dh": p256dh, "auth": auth}})
		return string(b)
	}
	for _, bad := range []string{
		subscription("http://fcm.googleapis.com/1", point, auth16), subscription("https://u:p@fcm.googleapis.com/1", point, auth16),
		subscription("https://fcm.googleapis.com/\x00", point, auth16), subscription("https://fcm.googleapis.com/1", "AAAA", auth16),
		subscription("https://fcm.googleapis.com.evil.example/1", point, auth16), subscription("https://evil.example/1", point, auth16),
		subscription("https://fcm.googleapis.com/1", point, "AAAA"),
	} {
		if status, _ := call(f.ardi, "POST", "/notifications/devices", bad); status != 400 {
			t.Errorf("%s: got %d", bad, status)
		}
	}
	good := subscription("https://fcm.googleapis.com/1", point, auth16)
	if status, body := call(f.ardi, "POST", "/notifications/devices", good); status != 204 {
		t.Fatalf("got %d %s", status, body)
	}
	f.want(f.event, "/1")
	if status, body := call(f.ardi, "POST", "/notifications/devices/remove", good); status != 204 {
		t.Fatalf("got %d %s", status, body)
	}
	f.want(f.event, "")
}

func TestDevicesThatNobodyIsSignedInOn(t *testing.T) {
	f := newFixture(t)
	f.addDevice(f.ardi, "/old")
	f.addDevice(f.ardi, "/other-key")
	f.addDevice(f.ardi, "/new")
	f.exec(`UPDATE push_subscriptions SET confirmed_at = now() - interval '31 days' WHERE endpoint LIKE '%/old'`)
	f.exec(`UPDATE push_subscriptions SET server_key = 'an older one' WHERE endpoint LIKE '%/other-key'`)
	f.want(f.event, "/new")
	f.addDevice(f.ardi, "/old") // the app was opened there again
	f.want(f.event, "/new,/old")
}
