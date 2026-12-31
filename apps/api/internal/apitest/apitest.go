// Package apitest runs the whole API for a test, on a database of its own.
// Previews come from the fixtures, so no other site is called.
package apitest

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"threadlink/api/internal/app"
	"threadlink/api/internal/config"
	"threadlink/api/internal/previews"
	"threadlink/api/internal/testdb"
)

// API is a running API and its database.
type API struct {
	T   *testing.T
	DB  *sql.DB
	App app.App
}

// New starts an API with test sign-in on.
func New(t *testing.T) *API {
	t.Helper()
	conn := testdb.New(t)
	cfg := config.Config{AppEnv: "test", JWTSigningKey: strings.Repeat("k", config.MinSigningKeyBytes), TestLogin: true}
	return &API{t, conn, app.New(conn, cfg, app.Outside{Previews: previews.NewFixtures()}, "test", slog.New(slog.DiscardHandler))}
}

// Response is what a call gave back.
type Response struct {
	Status int
	Header http.Header
	Raw    string
}

// Call sends one request as the owner of token, which may be empty. header is
// pairs of name and value.
func (a *API) Call(method, path, token, body string, header ...string) Response {
	a.T.Helper()
	req := httptest.NewRequestWithContext(a.T.Context(), method, path, strings.NewReader(body))
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	for i := 0; i+1 < len(header); i += 2 {
		req.Header.Set(header[i], header[i+1])
	}
	rec := httptest.NewRecorder()
	a.App.Handler.ServeHTTP(rec, req)
	return Response{rec.Code, rec.Header(), rec.Body.String()}
}

// Want fails the test unless the call gave this status and error code ("" for
// none).
func (a *API) Want(res Response, status int, code string) Response {
	a.T.Helper()
	var body struct {
		Error string `json:"error"`
	}
	_ = json.Unmarshal([]byte(res.Raw), &body)
	if res.Status != status || body.Error != code {
		a.T.Fatalf("got %d %s, want %d %q", res.Status, res.Raw, status, code)
	}
	return res
}

// Read parses a response.
func Read[T any](a *API, res Response) T {
	a.T.Helper()
	var v T
	if err := json.Unmarshal([]byte(res.Raw), &v); err != nil {
		a.T.Fatalf("body %q: %v", res.Raw, err)
	}
	return v
}

// SignIn returns an access token for the test person called name.
func (a *API) SignIn(name string) string {
	a.T.Helper()
	res := a.Want(a.Call("POST", "/auth/test-login", "", fmt.Sprintf(`{"name":%q}`, name)), 200, "")
	return Read[struct {
		Token string `json:"access_token"`
	}](a, res).Token
}

// Space makes a space for the first person and lets the others join. It
// returns the space's ID.
func (a *API) Space(tokens ...string) string {
	a.T.Helper()
	space := Read[struct {
		ID     string `json:"id"`
		Invite struct {
			Code string `json:"code"`
		} `json:"invite"`
	}](a, a.Want(a.Call("POST", "/spaces", tokens[0], `{"name":"Our space"}`), 201, ""))
	for _, token := range tokens[1:] {
		a.Want(a.Call("POST", "/invites/"+space.Invite.Code+"/accept", token, ""), 200, "")
	}
	return space.ID
}

// Me returns the ID of the owner of token.
func (a *API) Me(token string) string {
	a.T.Helper()
	return Read[struct {
		ID string `json:"id"`
	}](a, a.Want(a.Call("GET", "/me", token, ""), 200, "")).ID
}

// ID makes a link or note ID out of a number.
func ID(n int) string { return fmt.Sprintf("00000000-0000-4000-8000-%012d", n) }

// Send sends link n to the space.
func (a *API) Send(token, space string, n int, url, note string) Response {
	a.T.Helper()
	return a.Want(a.Call("POST", "/spaces/"+space+"/links", token,
		fmt.Sprintf(`{"id":%q,"url":%q,"note":%q}`, ID(n), url, note)), 201, "")
}

// Fill puts links 0 to n-1 in the space, sent by the person called name, one
// minute after another. It goes around the limit on sending.
func (a *API) Fill(name, space string, n int) {
	a.T.Helper()
	for i := range n {
		a.Exec(`INSERT INTO links (id, space_id, sender_id, url, domain, type, preview_pending, created_at)
		        SELECT $1, $2, id, 'https://example.com/a', 'example.com', 'link', false,
		               '2026-12-01'::timestamptz + make_interval(mins => $4) FROM users WHERE name = $3`, ID(i), space, name, i)
	}
}

// Exec changes the database directly.
func (a *API) Exec(query string, args ...any) {
	a.T.Helper()
	if _, err := a.DB.ExecContext(context.Background(), query, args...); err != nil {
		a.T.Fatal(err)
	}
}

// DoJobs does every waiting job.
func (a *API) DoJobs() {
	a.T.Helper()
	for {
		did, err := a.App.Jobs.Next(context.Background())
		if err != nil {
			a.T.Fatal(err)
		}
		if !did {
			return
		}
	}
}
