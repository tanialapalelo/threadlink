package auth_test

import (
	"net/http"
	"testing"

	"threadlink/api/internal/auth"
)

func TestOnlyAllowedEmailsSignIn(t *testing.T) {
	for _, c := range []struct {
		list, email string
		verified    bool
		status      int
	}{
		{"", "anyone@example.com", false, http.StatusOK},
		{" , ", "anyone@example.com", false, http.StatusOK},
		{"maya@example.com, Ardi@Example.com", "ardi@example.com", true, http.StatusOK},
		{"maya@example.com", "Maya@example.com", true, http.StatusOK},
		{"maya@example.com", "maya@example.com", false, http.StatusForbidden},
		{"maya@example.com", "ardi@example.com", true, http.StatusForbidden},
		{"maya@example.com", "", true, http.StatusForbidden},
	} {
		claims := &auth.GoogleClaims{Sub: "1", Email: c.email, EmailVerified: c.verified, Name: "Test Person"}
		api := newAPI(t, options{google: auth.OnlyFor(&fakeGoogle{claims: claims}, c.list)})
		res := api.post(api.browser(), "/api/auth/google", `{"id_token":"token"}`, true)
		if res.StatusCode != c.status {
			t.Errorf("%+v: got %d", c, res.StatusCode)
		}
		if c.status == http.StatusForbidden {
			wantError(t, res, c.status, "not_invited")
			if api.countUsers() != 0 {
				t.Errorf("%+v: an account was made", c)
			}
		}
	}
	if auth.OnlyFor(nil, "maya@example.com") != nil {
		t.Error("Google sign-in is off, and must stay off")
	}
}
