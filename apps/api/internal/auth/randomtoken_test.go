package auth_test

import (
    "testing"
    "threadlink/api/internal/auth"
)

func TestGenerateRefreshTokenIsRandomAndCorrectLength(t *testing.T) {
    a, err := auth.GenerateRefreshToken()
    if err != nil {
            t.Fatalf("GenerateRefreshToken: %v", err)
    }
    b, err := auth.GenerateRefreshToken()
    if err != nil {
        t.Fatalf("GenerateRefreshToken: %v", err)
    }

    if a == b {
        t.Fatal("two calls produced the same token")
    }
    if len(a) != 64 { // 32 bytes, hex-encoded
            t.Fatalf("got length %d, want 64", len(a))
    }
}

func TestHashRefreshTokenIsDeterministic(t *testing.T) {
    h1 := auth.HashRefreshToken("same-input")
    h2 := auth.HashRefreshToken("same-input")
    if h1 != h2 {
        t.Fatal("same input produced different hashes")
    }

    h3 := auth.HashRefreshToken("different-input")
    if h1 == h3 {
        t.Fatal("different input produced the same hash")
    }
}