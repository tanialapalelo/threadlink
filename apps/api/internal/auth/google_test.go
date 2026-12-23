package auth

import (
	"context"
	"testing"

	"google.golang.org/api/idtoken"
)

// fakeValidate stands in for Google's signature check, which needs Google's
// servers. It returns payload as if the signature were good.
func fakeValidate(payload *idtoken.Payload, gotAudience *string) validateFunc {
	return func(_ context.Context, _ string, audience string) (*idtoken.Payload, error) {
		*gotAudience = audience
		return payload, nil
	}
}

func googlePayload(issuer string) *idtoken.Payload {
	return &idtoken.Payload{
		Issuer:   issuer,
		Audience: "our-client-id",
		Subject:  "1234567890",
		Claims:   map[string]any{"email": "person@example.com", "name": "Test Person"},
	}
}

func TestGoogleVerifierAcceptsGoogleIssuers(t *testing.T) {
	for _, issuer := range []string{"accounts.google.com", "https://accounts.google.com"} {
		var audience string
		v := &googleVerifier{clientID: "our-client-id", validate: fakeValidate(googlePayload(issuer), &audience)}
		claims, err := v.Verify(context.Background(), "token")
		if err != nil {
			t.Fatalf("issuer %q: %v", issuer, err)
		}
		if audience != "our-client-id" {
			t.Errorf("issuer %q: checked audience %q, want our client ID", issuer, audience)
		}
		if claims.Sub != "1234567890" || claims.Name != "Test Person" {
			t.Errorf("issuer %q: got %+v", issuer, claims)
		}
	}
}

func TestGoogleVerifierRejectsOtherIssuers(t *testing.T) {
	for _, issuer := range []string{"", "https://evil.example", "accounts.google.com.evil.example", "http://accounts.google.com"} {
		var audience string
		v := &googleVerifier{clientID: "our-client-id", validate: fakeValidate(googlePayload(issuer), &audience)}
		if _, err := v.Verify(context.Background(), "token"); err == nil {
			t.Errorf("issuer %q was accepted", issuer)
		}
	}
}

// An empty audience would make idtoken.Validate skip the audience check.
func TestGoogleVerifierRefusesEmptyClientID(t *testing.T) {
	var audience string
	v := &googleVerifier{clientID: "", validate: fakeValidate(googlePayload("accounts.google.com"), &audience)}
	if _, err := v.Verify(context.Background(), "token"); err == nil {
		t.Fatal("a token was accepted without a client ID")
	}
}
