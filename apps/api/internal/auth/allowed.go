package auth

import (
	"context"
	"errors"
	"strings"
)

// ErrNotInvited means this server is closed, and the person is not on its list.
var ErrNotInvited = errors.New("not on the list of allowed emails")

type onlyFor struct {
	GoogleVerifier
	emails map[string]bool
}

// OnlyFor lets only the people with these addresses, separated by commas, sign
// in. An empty list lets everyone in.
func OnlyFor(google GoogleVerifier, emails string) GoogleVerifier {
	allowed := map[string]bool{}
	for email := range strings.SplitSeq(emails, ",") {
		if email = normal(email); email != "" {
			allowed[email] = true
		}
	}
	if google == nil || len(allowed) == 0 {
		return google
	}
	return onlyFor{google, allowed}
}

// Verify also needs Google's word that the address is really theirs.
func (o onlyFor) Verify(ctx context.Context, idToken string) (*GoogleClaims, error) {
	claims, err := o.GoogleVerifier.Verify(ctx, idToken)
	if err != nil {
		return nil, err //nolint:wrapcheck // this only adds a check
	}
	if !claims.EmailVerified || !o.emails[normal(claims.Email)] {
		return nil, ErrNotInvited
	}
	return claims, nil
}

func normal(email string) string { return strings.ToLower(strings.TrimSpace(email)) }
