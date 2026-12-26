package auth

import (
	"context"
	"errors"
	"fmt"

	"google.golang.org/api/idtoken"
)

// GoogleClaims is what we keep from a verified Google ID token.
type GoogleClaims struct {
	Sub   string
	Email string
	// EmailVerified is Google saying that the address is theirs.
	EmailVerified bool
	Name          string
}

// GoogleVerifier checks a Google ID token. It is an interface so tests can
// use a fake instead of Google's servers.
type GoogleVerifier interface {
	Verify(ctx context.Context, idToken string) (*GoogleClaims, error)
}

// validateFunc checks a token's signature, expiry and audience, as
// idtoken.Validate does.
type validateFunc func(ctx context.Context, idToken, audience string) (*idtoken.Payload, error)

type googleVerifier struct {
	clientID string
	validate validateFunc
}

// NewGoogleVerifier accepts tokens issued by Google for clientID.
func NewGoogleVerifier(clientID string) GoogleVerifier {
	return &googleVerifier{clientID: clientID, validate: idtoken.Validate}
}

// Verify checks the signature, expiry, audience and issuer.
func (v *googleVerifier) Verify(ctx context.Context, idToken string) (*GoogleClaims, error) {
	// idtoken.Validate skips the audience check when the audience is empty.
	if v.clientID == "" {
		return nil, errors.New("verify google token: no client ID")
	}
	payload, err := v.validate(ctx, idToken, v.clientID)
	if err != nil {
		return nil, fmt.Errorf("verify google token: %w", err)
	}
	// idtoken.Validate does not check the issuer.
	if payload.Issuer != "accounts.google.com" && payload.Issuer != "https://accounts.google.com" {
		return nil, fmt.Errorf("verify google token: issuer %q is not Google", payload.Issuer)
	}

	email, _ := payload.Claims["email"].(string)
	verified, _ := payload.Claims["email_verified"].(bool)
	name, _ := payload.Claims["name"].(string)
	return &GoogleClaims{Sub: payload.Subject, Email: email, EmailVerified: verified, Name: name}, nil
}
