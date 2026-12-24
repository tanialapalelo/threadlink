package auth

import (
	"context"
	"net/http"
	"strings"

	"threadlink/api/internal/server"
)

type userKey struct{}

// RequireUser lets a request through only with a valid access token, and puts
// the person's ID in its context.
func RequireUser(signingKey []byte) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			token, found := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
			userID, err := ParseAccessToken(token, signingKey)
			if !found || err != nil {
				server.WriteError(w, http.StatusUnauthorized, "signed_out", "Please sign in.")
				return
			}
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), userKey{}, userID)))
		})
	}
}

// UserID returns the signed-in person, set by RequireUser.
func UserID(ctx context.Context) string {
	id, _ := ctx.Value(userKey{}).(string)
	return id
}
