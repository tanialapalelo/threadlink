// Package auth signs people in and keeps their sessions: Google sign-in,
// test sign-in, refresh and logout.
//
// A session is a refresh token, stored only as a hash, that lasts 30 days
// from its last use. Each sign-in or refresh also gives a 15-minute access
// token.
package auth

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	AccessTokenTTL = 15 * time.Minute
	SessionTTL     = 30 * 24 * time.Hour

	maxTestNameLength = 50
)

var (
	// ErrGoogleOff means the API has no Google client ID.
	ErrGoogleOff = errors.New("google sign-in is off")
	// ErrInvalidGoogleToken means Google did not issue this token for us.
	ErrInvalidGoogleToken = errors.New("invalid google token")
	// ErrBadTestName means the test name is empty or too long.
	ErrBadTestName = errors.New("bad test name")
	// ErrNoSession means the refresh token is missing, unknown, expired or revoked.
	ErrNoSession = errors.New("no valid session")
)

// Session is what a sign-in or refresh gives the client.
type Session struct {
	AccessToken  string
	RefreshToken string
	ExpiresAt    time.Time // of the refresh token
}

// Service holds the sign-in rules.
type Service struct {
	repo       *Repository
	signingKey []byte
	google     GoogleVerifier // nil when Google sign-in is off
}

// NewService signs access tokens with signingKey. A nil google turns Google
// sign-in off.
func NewService(repo *Repository, signingKey []byte, google GoogleVerifier) *Service {
	return &Service{repo: repo, signingKey: signingKey, google: google}
}

// SignInWithGoogle starts a session for the owner of a Google ID token, and
// creates their account on first sign-in.
func (s *Service) SignInWithGoogle(ctx context.Context, idToken string) (Session, error) {
	if s.google == nil {
		return Session{}, ErrGoogleOff
	}
	claims, err := s.google.Verify(ctx, idToken)
	if err != nil {
		return Session{}, fmt.Errorf("%w: %w", ErrInvalidGoogleToken, err)
	}
	userID, err := s.repo.UpsertGoogleUser(ctx, claims.Sub, claims.Email, claims.Name)
	if err != nil {
		return Session{}, err
	}
	return s.start(ctx, userID)
}

// SignInForTest starts a session for the test person called name. The same
// name is always the same person.
func (s *Service) SignInForTest(ctx context.Context, name string) (Session, error) {
	name = strings.TrimSpace(name)
	if name == "" || utf8.RuneCountInString(name) > maxTestNameLength {
		return Session{}, ErrBadTestName
	}
	userID, err := s.repo.UpsertTestUser(ctx, name)
	if err != nil {
		return Session{}, err
	}
	return s.start(ctx, userID)
}

// Refresh gives a new access token and moves the session's end to 30 days
// from now. The refresh token keeps its value, so several open tabs that
// share it keep working.
func (s *Service) Refresh(ctx context.Context, refreshToken string) (Session, error) {
	if refreshToken == "" {
		return Session{}, ErrNoSession
	}
	expiresAt := time.Now().Add(SessionTTL)
	userID, err := s.repo.ExtendRefreshToken(ctx, HashRefreshToken(refreshToken), expiresAt)
	if err != nil {
		return Session{}, err
	}
	return s.issue(userID, refreshToken, expiresAt)
}

// Logout ends the session. An empty or unknown token is no error.
func (s *Service) Logout(ctx context.Context, refreshToken string) error {
	if refreshToken == "" {
		return nil
	}
	return s.repo.RevokeRefreshToken(ctx, HashRefreshToken(refreshToken))
}

func (s *Service) start(ctx context.Context, userID string) (Session, error) {
	refreshToken, err := GenerateRefreshToken()
	if err != nil {
		return Session{}, fmt.Errorf("generate refresh token: %w", err)
	}
	expiresAt := time.Now().Add(SessionTTL)
	if err := s.repo.CreateRefreshToken(ctx, userID, HashRefreshToken(refreshToken), expiresAt); err != nil {
		return Session{}, err
	}
	return s.issue(userID, refreshToken, expiresAt)
}

func (s *Service) issue(userID, refreshToken string, expiresAt time.Time) (Session, error) {
	accessToken, err := IssueAccessToken(userID, s.signingKey, AccessTokenTTL)
	if err != nil {
		return Session{}, fmt.Errorf("issue access token: %w", err)
	}
	return Session{AccessToken: accessToken, RefreshToken: refreshToken, ExpiresAt: expiresAt}, nil
}
