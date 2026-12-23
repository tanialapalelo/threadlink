package auth_test

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"threadlink/api/internal/auth"
)

func TestIssueAndParseAccessToken(t *testing.T) {
	key := []byte("test-signing-key")

	token, err := auth.IssueAccessToken("user-123", key, 15*time.Minute)
	if err != nil {
		t.Fatalf("IssueAccessToken: %v", err)
	}

	userID, err := auth.ParseAccessToken(token, key)
	if err != nil {
		t.Fatalf("ParseAccessToken: %v", err)
	}
	if userID != "user-123" {
		t.Fatalf("got %q, want %q", userID, "user-123")
	}
}

func TestParseExpiredAccessToken(t *testing.T) {
	key := []byte("test-signing-key")

	token, err := auth.IssueAccessToken("user-123", key, -1*time.Minute)
	if err != nil {
		t.Fatalf("IssueAccessToken: %v", err)
	}

	_, err = auth.ParseAccessToken(token, key)
	if !errors.Is(err, auth.ErrInvalidToken) {
		t.Fatalf("got %v, want auth.ErrInvalidToken", err)
	}
}

func TestParseTokenWrongKey(t *testing.T) {
	token, err := auth.IssueAccessToken("user-123", []byte("key-a"), 15*time.Minute)
	if err != nil {
		t.Fatalf("IssueAccessToken: %v", err)
	}

	_, err = auth.ParseAccessToken(token, []byte("key-b"))
	if !errors.Is(err, auth.ErrInvalidToken) {
		t.Fatalf("got %v, want auth.ErrInvalidToken", err)
	}
}

// Signed with the right key but another method: HS384, or no signature at all.
func TestParseAccessTokenAcceptsOnlyHS256(t *testing.T) {
	key := []byte(strings.Repeat("k", 32))
	claims := jwt.RegisteredClaims{
		Subject:   "user-123",
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Minute)),
	}
	hs384, err := jwt.NewWithClaims(jwt.SigningMethodHS384, claims).SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	none, err := jwt.NewWithClaims(jwt.SigningMethodNone, claims).SignedString(jwt.UnsafeAllowNoneSignatureType)
	if err != nil {
		t.Fatal(err)
	}
	for name, token := range map[string]string{"HS384": hs384, "none": none} {
		if _, err := auth.ParseAccessToken(token, key); !errors.Is(err, auth.ErrInvalidToken) {
			t.Errorf("%s: got %v, want auth.ErrInvalidToken", name, err)
		}
	}
}
