package auth

import (
    "context"

    "google.golang.org/api/idtoken"
)

type GoogleClaims struct {
    Sub   string
    Email string
    Name  string
}

// GoogleVerifier is an interface (not a concrete type) specifically so
// handler tests can substitute a fake implementation instead of calling
// Google's real servers.
type GoogleVerifier interface {
    Verify(ctx context.Context, idTokenString string) (*GoogleClaims, error)
}

type googleVerifier struct {
    clientID string
}

func NewGoogleVerifier(clientID string) GoogleVerifier {
    return &googleVerifier{clientID: clientID}
}

func (v *googleVerifier) Verify(ctx context.Context, idTokenString string) (*GoogleClaims, error) {
    payload, err := idtoken.Validate(ctx, idTokenString, v.clientID)
    if err != nil {
            return nil, err
    }

    email, _ := payload.Claims["email"].(string)
    name, _ := payload.Claims["name"].(string)

    return &GoogleClaims{
            Sub:   payload.Subject,
            Email: email,
            Name:  name,
    }, nil
}