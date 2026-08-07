package handler

import (
    "encoding/json"
    "net/http"
    "time"

    "threadlink/api/internal/auth"
    "threadlink/api/internal/user"
)

type googleSignInRequest struct {
    IDToken string `json:"id_token"`
}

type accessTokenResponse struct {
    AccessToken string `json:"access_token"`
}

func (h *Handler) GoogleSignIn(w http.ResponseWriter, r *http.Request) {
    var req googleSignInRequest
    if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.IDToken == "" {
        http.Error(w, "missing id_token", http.StatusBadRequest)
        return
    }

    claims, err := h.GoogleVerifier.Verify(r.Context(), req.IDToken)
    if err != nil {
        http.Error(w, "invalid id token", http.StatusUnauthorized)
        return
    }

    u, err := h.Users.FindByGoogleSub(r.Context(), claims.Sub)
    if err == user.ErrNotFound {
        u, err = h.Users.Create(r.Context(), claims.Sub, claims.Email, claims.Name)
    }
    if err != nil {
        http.Error(w, "internal error", http.StatusInternalServerError)
        return
    }

    rawRefreshToken, err := auth.GenerateRefreshToken()
    if err != nil {
        http.Error(w, "internal error", http.StatusInternalServerError)
        return
    }
    expiresAt := time.Now().Add(h.RefreshTokenTTL)
    if err := h.RefreshTokens.Create(r.Context(), u.ID, auth.HashRefreshToken(rawRefreshToken), expiresAt); err != nil {
        http.Error(w, "internal error", http.StatusInternalServerError)
        return
    }

    accessToken, err := auth.IssueAccessToken(u.ID, h.SigningKey, h.AccessTokenTTL)
    if err != nil {
        http.Error(w, "internal error", http.StatusInternalServerError)
        return
    }

    setRefreshCookie(w, rawRefreshToken, expiresAt, h.CookieDomain)
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(accessTokenResponse{AccessToken: accessToken})
}