package auth_test

import (
    "testing"
    "time"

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
    if err != auth.ErrInvalidToken {
        t.Fatalf("got %v, want auth.ErrInvalidToken", err)
    }
}

func TestParseTokenWrongKey(t *testing.T) {
    token, err := auth.IssueAccessToken("user-123", []byte("key-a"), 15*time.Minute)
    if err != nil {
        t.Fatalf("IssueAccessToken: %v", err)
    }

    _, err = auth.ParseAccessToken(token, []byte("key-b"))
    if err != auth.ErrInvalidToken {
        t.Fatalf("got %v, want auth.ErrInvalidToken", err)
    }
}
