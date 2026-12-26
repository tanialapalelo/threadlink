package previews

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"threadlink/api/internal/auth"
	"threadlink/api/internal/server"
	"threadlink/api/internal/testdb"
)

func TestParseURL(t *testing.T) {
	for raw, want := range map[string]string{
		" https://Example.com/a?b=c#d ":  "https://example.com/a?b=c#d",
		"http://bücher.example/x":        "http://xn--bcher-kva.example/x",
		"https://example.com:8443/":      "https://example.com:8443/",
		"https://My_site.example.com/a":  "https://my_site.example.com/a",
		"https://r3---sn-abc.example/x":  "https://r3---sn-abc.example/x",
		"https://foo-.example.com/":      "https://foo-.example.com/",
		"https://example.com/?q=\u202eé": "https://example.com/?q=%E2%80%AE%C3%A9",
	} {
		u, err := ParseURL(raw)
		if err != nil || u.String() != want {
			t.Errorf("%q: got %v %v, want %s", raw, u, err, want)
		}
	}
	for _, raw := range []string{
		"", "example.com", "javascript:alert(1)", "ftp://example.com", "file:///etc/passwd", "https://", "https:example.com",
		"https://google.com@evil.example/", "https://user:pass@example.com", "https://exa mple.com", "https://exa\nmple.com/",
		"https://\u200b/evil.example/login", "https://\u00ad:443/x", "https://./x", "https://example.com/?q=\xff",
		"data:text/html,x", "https://example.com/" + strings.Repeat("a", 2048),
	} {
		if u, err := ParseURL(raw); !errors.Is(err, ErrBadURL) {
			t.Errorf("%q: got %v %v, want ErrBadURL", raw, u, err)
		}
	}
}

func TestTypeByAddress(t *testing.T) {
	for raw, want := range map[string]string{
		"https://www.youtube.com/watch?v=1":          TypeVideo,
		"https://youtu.be/1":                         TypeVideo,
		"https://m.youtube.com/shorts/1":             TypeReel,
		"https://www.instagram.com/reel/1/":          TypeReel,
		"https://www.instagram.com/p/1/":             TypeLink,
		"https://vm.tiktok.com/1/":                   TypeReel,
		"https://open.spotify.com/episode/1":         TypePodcast,
		"https://open.spotify.com/intl-id/episode/1": TypePodcast,
		"https://open.spotify.com/track/1":           TypeLink,
		"https://notyoutube.com/watch":               TypeLink,
	} {
		u, _ := url.Parse(raw)
		if got := typeByAddress(u); got != want {
			t.Errorf("%s: got %s, want %s", raw, got, want)
		}
	}
}

// sites stands in for the internet: it answers by full address.
type sites map[string]func() (status int, contentType, body string)

func (s sites) RoundTrip(r *http.Request) (*http.Response, error) {
	rec := httptest.NewRecorder()
	answer, ok := s[r.URL.Scheme+"://"+r.URL.Host+r.URL.Path]
	if !ok {
		return nil, fmt.Errorf("no such site: %s", r.URL)
	}
	status, contentType, body := answer()
	rec.Header().Set("Content-Type", contentType)
	rec.WriteHeader(status)
	_, _ = rec.WriteString(body)
	res := rec.Result()
	res.Request = r
	return res, nil
}

func says(status int, contentType, body string) func() (int, string, string) {
	return func() (int, string, string) { return status, contentType, body }
}

func fetch(t *testing.T, s sites, raw string) (Found, error) {
	t.Helper()
	u, err := ParseURL(raw)
	if err != nil {
		t.Fatal(err)
	}
	return NewWebFetcher(&http.Client{Transport: s}).Fetch(context.Background(), u)
}

func TestPageWithOpenGraph(t *testing.T) {
	page := `<html><head><title>Plain</title>
		<meta property="og:title" content="Kyoto &amp; Nara,
		 slowly"><meta property="og:image" content="/pic.jpg"><meta property="og:type" content="article"></head></html>`
	got, err := fetch(t, sites{"https://kyoto.example/a": says(200, "text/html; charset=utf-8", page)}, "https://kyoto.example/a")
	want := Found{Title: "Kyoto & Nara, slowly", ThumbnailURL: "https://kyoto.example/pic.jpg", Type: TypeArticle}
	if err != nil || got != want {
		t.Fatalf("got %+v %v, want %+v", got, err, want)
	}
}

func TestPageWithOnlyATitleInAnOldCharset(t *testing.T) {
	page := "<title>Caf\xe9</title><body><svg><title>icon</title></svg>"
	got, err := fetch(t, sites{"https://old.example/": says(200, "text/html; charset=iso-8859-1", page)}, "https://old.example/")
	if err != nil || got.Title != "Café" {
		t.Fatalf("got %+v %v", got, err)
	}
}

func TestSitesWithNothingToSay(t *testing.T) {
	s := sites{
		"https://a.example/gone": says(404, "text/html", "<title>Not found</title>"),
		"https://a.example/file": says(200, "application/pdf", "%PDF"),
		"https://a.example/none": says(200, "text/html", ""),
		"https://a.example/busy": says(503, "text/html", ""),
		"https://a.example/pic":  says(200, "image/png", "x"),
	}
	for _, path := range []string{"gone", "file"} {
		if got, err := fetch(t, s, "https://a.example/"+path); err != nil || got != (Found{}) {
			t.Errorf("%s: got %+v %v", path, got, err)
		}
	}
	if got, err := fetch(t, s, "https://a.example/none"); err != nil || got.Title != "" {
		t.Errorf("none: got %+v %v", got, err)
	}
	if _, err := fetch(t, s, "https://a.example/busy"); err == nil {
		t.Error("busy: no error, so it would never be tried again")
	}
	if got, _ := fetch(t, s, "https://a.example/pic"); got.Type != TypeImage || got.ThumbnailURL != "https://a.example/pic" {
		t.Errorf("picture: got %+v", got)
	}
}

func TestOEmbedFirstThenThePage(t *testing.T) {
	embed := `{"title":"Pixar","thumbnail_url":"https://i.ytimg.com/vi/1/hqdefault.jpg"}`
	s := sites{"https://www.youtube.com/oembed": says(200, "application/json", embed)}
	got, err := fetch(t, s, "https://youtu.be/1")
	if err != nil || got.Title != "Pixar" || got.ThumbnailURL == "" {
		t.Fatalf("got %+v %v", got, err)
	}
	s = sites{
		"https://www.youtube.com/oembed": says(401, "text/plain", "Unauthorized"),
		"https://youtu.be/1":             says(200, "text/html", `<meta name="twitter:title" content="From the page">`),
	}
	if got, err := fetch(t, s, "https://youtu.be/1"); err != nil || got.Title != "From the page" {
		t.Fatalf("got %+v %v", got, err)
	}
}

func TestOEmbedThatIsBusyIsNotTheFinalAnswer(t *testing.T) {
	for status, final := range map[int]bool{429: false, 503: false, 404: true} {
		s := sites{
			"https://www.tiktok.com/oembed": says(status, "text/plain", ""),
			"https://www.tiktok.com/@a/1":   says(200, "text/html", "<body>"),
		}
		if _, err := fetch(t, s, "https://www.tiktok.com/@a/1"); (err == nil) != final {
			t.Errorf("oembed %d: got error %v, want final: %v", status, err, final)
		}
	}
}

func TestOnlyPublicHTTPSPictures(t *testing.T) {
	base, _ := url.Parse("https://site.example/a")
	for _, raw := range []string{
		"http://site.example/a.jpg", "https://192.168.1.1/a.jpg", "https://localhost/a.jpg", "https://router/a.jpg",
		"https://printer.local/a.jpg", "https://[::1]/a.jpg", "data:image/png;base64,AAAA", "javascript:alert(1)",
		"https://site.example:8443/a.jpg", "https://127.0.0.0x1/a.jpg", "https://u:p@site.example/a.jpg",
		"https://router.lan/a.jpg", "https://nas.home.arpa/a.jpg", "https://printer.home/a.jpg",
	} {
		if got := imageURL(base, raw); got != "" {
			t.Errorf("%s: got %s, want nothing", raw, got)
		}
	}
	if got := imageURL(base, "//cdn.example/a.jpg"); got != "https://cdn.example/a.jpg" {
		t.Errorf("got %s", got)
	}
}

func TestTitlesAreOneSafeLine(t *testing.T) {
	if got := cleanTitle("  a\n\tb \u202ec\xff "); got != "a b c" {
		t.Errorf("got %q", got)
	}
	if got := []rune(cleanTitle(strings.Repeat("é", 400))); len(got) != maxTitleLength || got[len(got)-1] != '…' {
		t.Errorf("got %d characters", len(got))
	}
}

type fetcherFunc func(*url.URL) (Found, error)

func (f fetcherFunc) Fetch(_ context.Context, u *url.URL) (Found, error) { return f(u) }

func TestRoute(t *testing.T) {
	conn := testdb.New(t)
	asked, broken := 0, true
	fetcher := fetcherFunc(func(*url.URL) (Found, error) {
		asked++
		if broken {
			return Found{}, errors.New("get https://site.example/private-path: timeout")
		}
		return Found{Title: "Hello", Type: TypeArticle}, nil
	})
	key := []byte(strings.Repeat("k", 32))
	var logs bytes.Buffer
	log := slog.New(slog.NewJSONHandler(&logs, nil))
	h := server.New(server.Deps{DB: conn, Log: log, Routes: Routes(NewService(conn, fetcher), auth.RequireUser(key), PerPerson(), log)})
	people := map[string]string{}
	for _, name := range []string{"maya", "ardi", "dewi"} {
		var id string
		if err := conn.QueryRow(`INSERT INTO users (test_name, email, name) VALUES ($1, '', $1) RETURNING id`, name).Scan(&id); err != nil {
			t.Fatal(err)
		}
		people[name] = id
	}
	call := func(person, body string) (int, Preview, string) {
		req := httptest.NewRequest("POST", "/link-previews", strings.NewReader(body))
		if person != "" {
			token, err := auth.IssueAccessToken(people[person], key, auth.AccessTokenTTL)
			if err != nil {
				t.Fatal(err)
			}
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		var p Preview
		_ = json.Unmarshal(rec.Body.Bytes(), &p)
		return rec.Code, p, rec.Body.String()
	}
	link := `{"url":"https://www.site.example/private-path"}`

	if status, _, _ := call("", link); status != 401 {
		t.Fatalf("signed out: got %d", status)
	}
	if status, _, body := call("maya", `{"url":"javascript:alert(1)"}`); status != 400 || !strings.Contains(body, "bad_url") {
		t.Fatalf("bad address: got %d %s", status, body)
	}

	// A site that does not answer still gives its domain, and is asked again.
	if status, p, body := call("maya", link); status != 200 || p.Domain != "site.example" || p.Title != "" || p.Type != TypeLink {
		t.Fatalf("got %d %s", status, body)
	}
	if strings.Contains(logs.String(), "private-path") {
		t.Fatalf("the log has the full address: %s", logs.String())
	}
	broken = false
	for range 2 {
		if _, p, body := call("maya", link); p.Title != "Hello" || p.Type != TypeArticle {
			t.Fatalf("got %s", body)
		}
	}
	if asked != 2 {
		t.Fatalf("the site was asked %d times, want 2: the last answer is kept", asked)
	}
	if _, err := conn.Exec(`UPDATE link_previews SET fetched_at = now() - interval '25 hours'`); err != nil {
		t.Fatal(err)
	}
	if call("maya", link); asked != 3 {
		t.Fatalf("a day-old preview was not refreshed")
	}

	for range perMinute {
		call("ardi", link)
	}
	if status, _, _ := call("ardi", link); status != 429 {
		t.Fatalf("got %d, want 429 after %d previews", status, perMinute)
	}
	if status, _, _ := call("dewi", link); status != 200 {
		t.Fatalf("somebody else is limited too: %d", status)
	}

	// A broken database is not the site's fault, and must be seen in the log.
	logs.Reset()
	if err := conn.Close(); err != nil {
		t.Fatal(err)
	}
	if status, _, body := call("dewi", link); status != 500 {
		t.Fatalf("without a database: %d %s", status, body)
	}
	if !strings.Contains(logs.String(), `"level":"ERROR"`) {
		t.Fatalf("not logged as an error: %s", logs.String())
	}
}

func TestOldPreviewsAreDropped(t *testing.T) {
	conn := testdb.New(t)
	for i, age := range []string{"25 hours", "23 hours"} {
		if _, err := conn.Exec(`INSERT INTO link_previews (url_hash, title, thumbnail_url, type, fetched_at)
			VALUES ($1, '', '', 'link', now() - $2::interval)`, []byte{byte(i)}, age); err != nil {
			t.Fatal(err)
		}
	}
	ctx, stop := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		defer close(done)
		NewService(conn, NewFixtures()).KeepClean(ctx, slog.New(slog.DiscardHandler))
	}()
	left := 2
	for range 100 {
		if err := conn.QueryRow(`SELECT count(*) FROM link_previews`).Scan(&left); err != nil {
			t.Fatal(err)
		}
		if left == 1 {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	stop()
	<-done
	if left != 1 {
		t.Fatalf("%d left, want only the young one", left)
	}
}
