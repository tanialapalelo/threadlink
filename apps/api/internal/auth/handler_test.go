package auth_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"threadlink/api/internal/auth"
	"threadlink/api/internal/server"
	"threadlink/api/internal/testdb"
)

const cookieName = "threadlink_refresh_token"

var signingKey = []byte(strings.Repeat("k", 32))

type fakeGoogle struct {
	claims *auth.GoogleClaims
	err    error
	calls  int
}

func (f *fakeGoogle) Verify(context.Context, string) (*auth.GoogleClaims, error) {
	f.calls++
	return f.claims, f.err
}

type options struct {
	google    auth.GoogleVerifier
	testLogin bool
}

// testAPI is the whole API behind the path the browser sees: requests go to
// /api/..., and the prefix is removed as the reverse proxy does. It runs over
// TLS so the cookie jar handles the Secure cookie as a browser would.
type testAPI struct {
	t   *testing.T
	db  *sql.DB
	srv *httptest.Server
}

func newAPI(t *testing.T, o options) *testAPI {
	t.Helper()
	conn := testdb.New(t)
	log := slog.New(slog.DiscardHandler)
	svc := auth.NewService(auth.NewRepository(conn), signingKey, o.google)
	h := server.New(server.Deps{DB: conn, Log: log, Auth: auth.NewHandler(svc, o.testLogin, log)})
	srv := httptest.NewTLSServer(http.StripPrefix("/api", h))
	t.Cleanup(srv.Close)
	return &testAPI{t: t, db: conn, srv: srv}
}

// browser returns a client with its own cookie jar.
func (a *testAPI) browser() *http.Client {
	jar, err := cookiejar.New(nil)
	if err != nil {
		a.t.Fatal(err)
	}
	return &http.Client{Transport: a.srv.Client().Transport, Jar: jar}
}

func (a *testAPI) url(path string) *url.URL {
	u, err := url.Parse(a.srv.URL + path)
	if err != nil {
		a.t.Fatal(err)
	}
	return u
}

// post sends a POST to path, with the web app's header if web is true.
func (a *testAPI) post(c *http.Client, path, body string, web bool) *http.Response {
	a.t.Helper()
	req, err := http.NewRequest(http.MethodPost, a.srv.URL+path, strings.NewReader(body))
	if err != nil {
		a.t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	if web {
		req.Header.Set("X-ThreadLink-Client", "web")
	}
	res, err := c.Do(req)
	if err != nil {
		a.t.Fatal(err)
	}
	a.t.Cleanup(func() { _ = res.Body.Close() })
	return res
}

// refreshCookie returns the refresh cookie the jar would send to the API.
func (a *testAPI) refreshCookie(c *http.Client) *http.Cookie {
	for _, ck := range c.Jar.Cookies(a.url("/api/auth/refresh")) {
		if ck.Name == cookieName {
			return ck
		}
	}
	return nil
}

func (a *testAPI) tokenExpiry() time.Time {
	a.t.Helper()
	var expires time.Time
	if err := a.db.QueryRowContext(context.Background(), `SELECT expires_at FROM refresh_tokens`).Scan(&expires); err != nil {
		a.t.Fatal(err)
	}
	return expires
}

func (a *testAPI) countUsers() int {
	a.t.Helper()
	var n int
	if err := a.db.QueryRowContext(context.Background(), `SELECT count(*) FROM users`).Scan(&n); err != nil {
		a.t.Fatal(err)
	}
	return n
}

// accessToken checks a 200 answer and returns the user ID and lifetime of
// the access token in it.
func accessToken(t *testing.T, res *http.Response) (string, time.Duration) {
	t.Helper()
	if res.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(res.Body)
		t.Fatalf("got %d %s, want 200", res.StatusCode, body)
	}
	var body struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(res.Body).Decode(&body); err != nil {
		t.Fatal(err)
	}
	userID, err := auth.ParseAccessToken(body.AccessToken, signingKey)
	if err != nil {
		t.Fatalf("access token: %v", err)
	}
	claims := &jwt.RegisteredClaims{}
	if _, _, err := jwt.NewParser().ParseUnverified(body.AccessToken, claims); err != nil {
		t.Fatal(err)
	}
	return userID, claims.ExpiresAt.Sub(claims.IssuedAt.Time)
}

func wantError(t *testing.T, res *http.Response, status int, code string) {
	t.Helper()
	var body map[string]string
	_ = json.NewDecoder(res.Body).Decode(&body)
	if res.StatusCode != status || body["error"] != code || body["message"] == "" {
		t.Fatalf("got %d %v, want %d %s", res.StatusCode, body, status, code)
	}
}

func wantNoCookie(t *testing.T, res *http.Response) {
	t.Helper()
	if cookies := res.Cookies(); len(cookies) != 0 {
		t.Fatalf("got cookies %v, want none", cookies)
	}
}

func wantSessionCookie(t *testing.T, res *http.Response) *http.Cookie {
	t.Helper()
	cookies := res.Cookies()
	if len(cookies) != 1 || cookies[0].Name != cookieName {
		t.Fatalf("got cookies %v, want one %s", cookies, cookieName)
	}
	c := cookies[0]
	if c.Path != "/api/auth" || c.Domain != "" || !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteStrictMode {
		t.Fatalf("got cookie %q, want Path=/api/auth, no Domain, HttpOnly, Secure, SameSite=Strict", c.Raw)
	}
	return c
}

func TestSignInRefreshLogoutInABrowser(t *testing.T) {
	api := newAPI(t, options{testLogin: true})
	browser := api.browser()

	signIn := api.post(browser, "/api/auth/test-login", `{"name":"alice"}`, false)
	userID, lifetime := accessToken(t, signIn)
	wantSessionCookie(t, signIn)
	if lifetime != 15*time.Minute {
		t.Errorf("access token lasts %v, want 15m", lifetime)
	}
	captured := api.refreshCookie(browser)
	if captured == nil {
		t.Fatal("the browser would not send the cookie to /api/auth/refresh")
	}
	if got := browser.Jar.Cookies(api.url("/api/health")); len(got) != 0 {
		t.Errorf("the browser would send %v to /api/health, want the cookie only under /api/auth", got)
	}

	refreshed, _ := accessToken(t, api.post(browser, "/api/auth/refresh", "", true))
	if refreshed != userID {
		t.Fatalf("refresh signed in %s, want %s", refreshed, userID)
	}

	logout := api.post(browser, "/api/auth/logout", "", true)
	if logout.StatusCode != http.StatusNoContent {
		t.Fatalf("logout: got %d, want 204", logout.StatusCode)
	}
	if api.refreshCookie(browser) != nil {
		t.Fatal("logout left the cookie in the browser")
	}

	// Someone who copied the cookie before logout cannot use it afterwards.
	thief := api.browser()
	thief.Jar.SetCookies(api.url("/api/auth"), []*http.Cookie{{Name: cookieName, Value: captured.Value, Path: "/api/auth", Secure: true}})
	wantError(t, api.post(thief, "/api/auth/refresh", "", true), http.StatusUnauthorized, "session_expired")
}

func TestRefreshExtendsExpiryAndKeepsValue(t *testing.T) {
	api := newAPI(t, options{testLogin: true})
	browser := api.browser()
	accessToken(t, api.post(browser, "/api/auth/test-login", `{"name":"alice"}`, false))
	before := api.refreshCookie(browser).Value

	// The session is 29 days old.
	if _, err := api.db.ExecContext(context.Background(), `UPDATE refresh_tokens SET expires_at = now() + interval '1 day'`); err != nil {
		t.Fatal(err)
	}

	res := api.post(browser, "/api/auth/refresh", "", true)
	accessToken(t, res)
	cookie := wantSessionCookie(t, res)
	if cookie.Value != before {
		t.Error("refresh changed the token value")
	}
	want := time.Now().Add(30 * 24 * time.Hour)
	if d := api.tokenExpiry().Sub(want).Abs(); d > time.Minute {
		t.Errorf("database expiry is %v off 30 days from now", d)
	}
	if d := cookie.Expires.Sub(want).Abs(); d > time.Minute {
		t.Errorf("cookie expiry is %v off 30 days from now", d)
	}
}

func TestRefreshRejectsBadSessions(t *testing.T) {
	api := newAPI(t, options{testLogin: true})
	browser := api.browser()
	accessToken(t, api.post(browser, "/api/auth/test-login", `{"name":"alice"}`, false))
	value := api.refreshCookie(browser).Value

	withCookie := func(v string) *http.Client {
		c := api.browser()
		c.Jar.SetCookies(api.url("/api/auth"), []*http.Cookie{{Name: cookieName, Value: v, Path: "/api/auth", Secure: true}})
		return c
	}
	exec := func(query string) {
		if _, err := api.db.ExecContext(context.Background(), query); err != nil {
			t.Fatal(err)
		}
	}

	wantError(t, api.post(api.browser(), "/api/auth/refresh", "", true), http.StatusUnauthorized, "session_expired")
	wantError(t, api.post(withCookie("unknown"), "/api/auth/refresh", "", true), http.StatusUnauthorized, "session_expired")

	exec(`UPDATE refresh_tokens SET expires_at = now() - interval '1 second'`)
	wantError(t, api.post(withCookie(value), "/api/auth/refresh", "", true), http.StatusUnauthorized, "session_expired")

	exec(`UPDATE refresh_tokens SET expires_at = now() + interval '1 day', revoked_at = now()`)
	wantError(t, api.post(withCookie(value), "/api/auth/refresh", "", true), http.StatusUnauthorized, "session_expired")
}

func TestLogoutWithoutCookie(t *testing.T) {
	api := newAPI(t, options{})
	res := api.post(api.browser(), "/api/auth/logout", "", true)
	if res.StatusCode != http.StatusNoContent {
		t.Fatalf("got %d, want 204", res.StatusCode)
	}
}

func TestCookieRoutesNeedTheWebHeader(t *testing.T) {
	google := &fakeGoogle{claims: &auth.GoogleClaims{Sub: "1234567890", Email: "person@example.com", Name: "Test Person"}}
	api := newAPI(t, options{google: google, testLogin: true})
	browser := api.browser()
	accessToken(t, api.post(browser, "/api/auth/test-login", `{"name":"alice"}`, false))
	if _, err := api.db.ExecContext(context.Background(), `UPDATE refresh_tokens SET expires_at = now() + interval '1 day'`); err != nil {
		t.Fatal(err)
	}
	expiry := api.tokenExpiry()

	for _, value := range []string{"", "mobile"} {
		for _, path := range []string{"/api/auth/google", "/api/auth/refresh", "/api/auth/logout"} {
			req, err := http.NewRequest(http.MethodPost, api.srv.URL+path, strings.NewReader(`{"id_token":"x"}`))
			if err != nil {
				t.Fatal(err)
			}
			if value != "" {
				req.Header.Set("X-ThreadLink-Client", value)
			}
			res, err := browser.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			wantNoCookie(t, res)
			wantError(t, res, http.StatusForbidden, "client_header_required")
			_ = res.Body.Close()
		}
	}

	if google.calls != 0 || api.countUsers() != 1 {
		t.Errorf("google: verifier called %d times, %d users; want nothing done", google.calls, api.countUsers())
	}
	if got := api.tokenExpiry(); !got.Equal(expiry) {
		t.Errorf("refresh: expiry moved from %v to %v", expiry, got)
	}
	if api.refreshCookie(browser) == nil {
		t.Fatal("logout: the cookie was cleared")
	}
	// The session still works, so logout did not revoke it.
	accessToken(t, api.post(browser, "/api/auth/refresh", "", true))
}

func TestGoogleSignIn(t *testing.T) {
	google := &fakeGoogle{claims: &auth.GoogleClaims{Sub: "1234567890", Email: "person@example.com", Name: "Test Person"}}
	api := newAPI(t, options{google: google})

	res := api.post(api.browser(), "/api/auth/google", `{"id_token":"token"}`, true)
	first, lifetime := accessToken(t, res)
	wantSessionCookie(t, res)
	if lifetime != 15*time.Minute {
		t.Errorf("access token lasts %v, want 15m", lifetime)
	}

	again, _ := accessToken(t, api.post(api.browser(), "/api/auth/google", `{"id_token":"token"}`, true))
	if again != first || api.countUsers() != 1 {
		t.Fatalf("second sign-in: user %s and %d users, want the same one user", again, api.countUsers())
	}
}

func TestGoogleSignInRejectsABadToken(t *testing.T) {
	api := newAPI(t, options{google: &fakeGoogle{err: errors.New("bad signature")}})
	res := api.post(api.browser(), "/api/auth/google", `{"id_token":"token"}`, true)
	wantNoCookie(t, res)
	wantError(t, res, http.StatusUnauthorized, "invalid_google_token")
	if api.countUsers() != 0 {
		t.Fatal("a user was created")
	}
}

func TestGoogleSignInNeedsAnIDToken(t *testing.T) {
	google := &fakeGoogle{}
	api := newAPI(t, options{google: google})
	for _, body := range []string{"", "{}", `{"id_token":""}`, "not json"} {
		wantError(t, api.post(api.browser(), "/api/auth/google", body, true), http.StatusBadRequest, "bad_request")
	}
	if google.calls != 0 {
		t.Fatal("the verifier was called")
	}
}

// Without a client ID the audience check would be skipped, so nothing is verified.
func TestGoogleSignInOffWithoutClientID(t *testing.T) {
	api := newAPI(t, options{google: nil})
	res := api.post(api.browser(), "/api/auth/google", `{"id_token":"token"}`, true)
	wantNoCookie(t, res)
	wantError(t, res, http.StatusServiceUnavailable, "google_sign_in_off")
}

func TestTestLoginIsMissingWhenOff(t *testing.T) {
	api := newAPI(t, options{testLogin: false})
	res := api.post(api.browser(), "/api/auth/test-login", `{"name":"alice"}`, false)
	wantNoCookie(t, res)
	wantError(t, res, http.StatusNotFound, "not_found")
}

func TestTestLoginNameIsThePerson(t *testing.T) {
	google := &fakeGoogle{claims: &auth.GoogleClaims{Sub: "alice", Email: "person@example.com", Name: "alice"}}
	api := newAPI(t, options{google: google, testLogin: true})
	signIn := func(name string) string {
		id, _ := accessToken(t, api.post(api.browser(), "/api/auth/test-login", `{"name":"`+name+`"}`, false))
		return id
	}

	alice := signIn("alice")
	if again := signIn("alice"); again != alice {
		t.Errorf("alice signed in as %s, then %s", alice, again)
	}
	if bob := signIn("bob"); bob == alice {
		t.Error("bob signed in as alice")
	}
	// A Google account whose ID happens to be "alice" is someone else.
	googleAlice, _ := accessToken(t, api.post(api.browser(), "/api/auth/google", `{"id_token":"token"}`, true))
	if googleAlice == alice {
		t.Error("the Google account and the test person are the same user")
	}
}

func TestTestLoginNeedsAName(t *testing.T) {
	api := newAPI(t, options{testLogin: true})
	for _, body := range []string{"", "{}", `{"name":""}`, `{"name":"   "}`, `{"name":"` + strings.Repeat("a", 51) + `"}`} {
		res := api.post(api.browser(), "/api/auth/test-login", body, false)
		wantNoCookie(t, res)
		wantError(t, res, http.StatusBadRequest, "bad_request")
	}
}
