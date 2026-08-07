package handler_test

import (
    "context"
    "encoding/json"
    "net/http"
    "net/http/httptest"
    "strings"
    "testing"
    "time"

    "threadlink/api/internal/auth"
    "threadlink/api/internal/handler"
    "threadlink/api/internal/refreshtoken"
    "threadlink/api/internal/testdb"
    "threadlink/api/internal/user"
)

type fakeVerifier struct {
    claims *auth.GoogleClaims
    err    error
}

func (f *fakeVerifier) Verify(ctx context.Context, idToken string) (*auth.GoogleClaims, error) {
    return f.claims, f.err
}

func TestGoogleSignInNewUser(t *testing.T) {
    tx := testdb.BeginTx(t)
    h := handler.New(
        user.NewRepository(tx),
        refreshtoken.NewRepository(tx),
        &fakeVerifier{claims: &auth.GoogleClaims{Sub: "sub-1", Email: "a@example.com", Name: "Ada"}},
        []byte("test-key"),
        15*time.Minute,
        30*24*time.Hour,
        "",
    )

    req := httptest.NewRequest(http.MethodPost, "/auth/google", strings.NewReader(`{"id_token":"fake"}`))
    rec := httptest.NewRecorder()

    h.GoogleSignIn(rec, req)

    if rec.Code != http.StatusOK {
        t.Fatalf("got status %d, body %s", rec.Code, rec.Body.String())
    }
    var body struct {
        AccessToken string `json:"access_token"`
    }
    if err := json.NewDecoder(rec.Body).Decode(&body); err != nil {
        t.Fatalf("decode response: %v", err)
    }
    if body.AccessToken == "" {
        t.Fatal("expected a non-empty access_token")
    }

    cookies := rec.Result().Cookies()
    if len(cookies) != 1 || cookies[0].Name != "threadlink_refresh_token" {
        t.Fatalf("got cookies %+v, want one threadlink_refresh_token cookie", cookies)
    }
}

func TestGoogleSignInInvalidToken(t *testing.T) {
    tx := testdb.BeginTx(t)
    h := handler.New(
        user.NewRepository(tx),
        refreshtoken.NewRepository(tx),
        &fakeVerifier{err: context.DeadlineExceeded},
        []byte("test-key"),
        15*time.Minute,
        30*24*time.Hour,
        "",
    )

    req := httptest.NewRequest(http.MethodPost, "/auth/google", strings.NewReader(`{"id_token":"fake"}`))
    rec := httptest.NewRecorder()

    h.GoogleSignIn(rec, req)

    if rec.Code != http.StatusUnauthorized {
        t.Fatalf("got status %d, want 401", rec.Code)
    }
}