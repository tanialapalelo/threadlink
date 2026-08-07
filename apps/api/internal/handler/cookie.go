package handler

import (
    "net/http"
    "time"
)

const refreshCookieName = "threadlink_refresh_token"

func setRefreshCookie(w http.ResponseWriter, value string, expiresAt time.Time, domain string) {
    http.SetCookie(w, &http.Cookie{
        Name:     refreshCookieName,
        Value:    value,
        Path:     "/auth/refresh",
        Domain:   domain,
        Expires:  expiresAt,
        HttpOnly: true,
        Secure:   true,
        SameSite: http.SameSiteStrictMode,
    })
}

func clearRefreshCookie(w http.ResponseWriter, domain string) {
    http.SetCookie(w, &http.Cookie{
        Name:     refreshCookieName,
        Value:    "",
        Path:     "/auth/refresh",
        Domain:   domain,
        Expires:  time.Unix(0, 0),
        MaxAge:   -1,
        HttpOnly: true,
        Secure:   true,
        SameSite: http.SameSiteStrictMode,
    })
}