package auth

import (
    "errors"
    "time"

    "github.com/golang-jwt/jwt/v5"
)

var ErrInvalidToken = errors.New("invalid access token")

func IssueAccessToken(userID string, signingKey []byte, ttl time.Duration) (string, error) {
    claims := jwt.RegisteredClaims{
            Subject:   userID,
            IssuedAt:  jwt.NewNumericDate(time.Now()),
            ExpiresAt: jwt.NewNumericDate(time.Now().Add(ttl)),
    }
    token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
    return token.SignedString(signingKey)
}
func ParseAccessToken(tokenString string, signingKey []byte) (string, error) {
    claims := &jwt.RegisteredClaims{}
    token, err := jwt.ParseWithClaims(tokenString, claims, func(t *jwt.Token) (any, error) {
            return signingKey, nil
    })
    if err != nil || !token.Valid {
            return "", ErrInvalidToken
    }
    return claims.Subject, nil
}
