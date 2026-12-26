// Package config reads every setting from the environment, once, at startup.
package config

import (
	"errors"
	"fmt"
	"strings"

	"threadlink/api/internal/notifications"
)

// MinSigningKeyBytes is the shortest JWT_SIGNING_KEY the API accepts.
const MinSigningKeyBytes = 32

// Config holds the API's settings.
type Config struct {
	Port        string
	DatabaseURL string
	AppEnv      string // production, development or test

	// JWTSigningKey signs access tokens with HS256.
	JWTSigningKey string
	// GoogleClientID is the audience a Google ID token must have. Empty only
	// outside production, and then Google sign-in is off.
	GoogleClientID string
	// AllowedEmails closes sign-in to everyone but these addresses, separated
	// by commas. Empty is open.
	AllowedEmails string
	// TestLogin turns on POST /auth/test-login. Never in production.
	TestLogin bool
	// TrustProxy makes the API take the client's address from X-Real-IP. Only
	// behind a proxy that sets it, or anyone can write their own.
	TrustProxy bool
	// PreviewFixtures answers link previews from a fixed list instead of
	// asking the sites. For QA and tests only.
	PreviewFixtures bool
	// PushIdentity signs notifications. Without it none are sent.
	PushIdentity *notifications.Identity
	// AlertWebhookURL is told about errors. Without it they are only logged.
	AlertWebhookURL string
}

// Load reads the settings through getenv. AppEnv defaults to production, so a
// forgotten setting is the safe one.
func Load(getenv func(string) string) (Config, error) {
	c := Config{
		Port:            withDefault(getenv("PORT"), "8080"),
		DatabaseURL:     getenv("DATABASE_URL"),
		AppEnv:          withDefault(getenv("APP_ENV"), "production"),
		JWTSigningKey:   getenv("JWT_SIGNING_KEY"),
		GoogleClientID:  getenv("GOOGLE_CLIENT_ID"),
		AllowedEmails:   getenv("ALLOWED_EMAILS"),
		AlertWebhookURL: getenv("ALERT_WEBHOOK_URL"),
	}
	if c.DatabaseURL == "" {
		return Config{}, errors.New("DATABASE_URL is not set")
	}
	switch c.AppEnv {
	case "production", "development", "test":
	default:
		return Config{}, fmt.Errorf("APP_ENV is %q, want production, development or test", c.AppEnv)
	}
	if len(c.JWTSigningKey) < MinSigningKeyBytes {
		return Config{}, fmt.Errorf("JWT_SIGNING_KEY is shorter than %d bytes", MinSigningKeyBytes)
	}
	// The address is a secret, so the error leaves it out.
	if c.AlertWebhookURL != "" && !strings.HasPrefix(c.AlertWebhookURL, "https://") {
		return Config{}, errors.New("ALERT_WEBHOOK_URL does not start with https://")
	}
	// Something is written there, so sign-in was meant to be closed.
	if c.AllowedEmails != "" && !strings.Contains(c.AllowedEmails, "@") {
		return Config{}, errors.New("ALLOWED_EMAILS has no email address in it")
	}
	production := c.AppEnv == "production"
	if production && c.GoogleClientID == "" {
		return Config{}, errors.New("GOOGLE_CLIENT_ID is not set")
	}
	switch v := getenv("TEST_LOGIN"); v {
	case "", "false":
	case "true":
		if production {
			return Config{}, errors.New("TEST_LOGIN=true is not allowed when APP_ENV is production")
		}
		c.TestLogin = true
	default:
		return Config{}, fmt.Errorf("TEST_LOGIN is %q, want true or false", v)
	}
	switch v := getenv("TRUST_PROXY"); v {
	case "", "false":
	case "true":
		c.TrustProxy = true
	default:
		return Config{}, fmt.Errorf("TRUST_PROXY is %q, want true or false", v)
	}
	switch v := getenv("PREVIEW_MODE"); v {
	case "", "live":
	case "fixtures":
		if production {
			return Config{}, errors.New("PREVIEW_MODE=fixtures is not allowed when APP_ENV is production")
		}
		c.PreviewFixtures = true
	default:
		return Config{}, fmt.Errorf("PREVIEW_MODE is %q, want live or fixtures", v)
	}
	if private := getenv("VAPID_PRIVATE_KEY"); private != "" {
		identity, err := notifications.ParseIdentity(private, getenv("VAPID_SUBJECT"))
		if err != nil {
			return Config{}, fmt.Errorf("VAPID_PRIVATE_KEY and VAPID_SUBJECT: %w", err)
		}
		c.PushIdentity = identity
	}
	return c, nil
}

func withDefault(value, fallback string) string {
	if value == "" {
		return fallback
	}
	return value
}
