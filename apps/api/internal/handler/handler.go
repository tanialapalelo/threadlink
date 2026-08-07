package handler

import (
    "time"

    "threadlink/api/internal/auth"
    "threadlink/api/internal/refreshtoken"
    "threadlink/api/internal/user"
)

type Handler struct {
    Users           *user.Repository
    RefreshTokens   *refreshtoken.Repository
    GoogleVerifier  auth.GoogleVerifier
    SigningKey      []byte
    AccessTokenTTL  time.Duration
    RefreshTokenTTL time.Duration
    CookieDomain    string
}
func New(
    users *user.Repository,
    refreshTokens *refreshtoken.Repository,
    verifier auth.GoogleVerifier,
    signingKey []byte,
    accessTokenTTL time.Duration,
    refreshTokenTTL time.Duration,
    cookieDomain string,
) *Handler {
    return &Handler{
            Users:           users,
            RefreshTokens:   refreshTokens,
            GoogleVerifier:  verifier,
            SigningKey:      signingKey,
            AccessTokenTTL:  accessTokenTTL,
            RefreshTokenTTL: refreshTokenTTL,
            CookieDomain:    cookieDomain,
    }
}
