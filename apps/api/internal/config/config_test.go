package config_test

import (
	"strings"
	"testing"

	"threadlink/api/internal/config"
)

// A fake key of exactly 32 bytes, the shortest that is accepted.
var signingKey = strings.Repeat("k", 32)

func env(values map[string]string) func(string) string {
	return func(key string) string { return values[key] }
}

// valid returns settings that load, with the given changes. An empty value
// removes the setting.
func valid(changes map[string]string) func(string) string {
	values := map[string]string{
		"DATABASE_URL":     "postgres://db",
		"JWT_SIGNING_KEY":  signingKey,
		"GOOGLE_CLIENT_ID": "client.apps.example",
	}
	for k, v := range changes {
		values[k] = v
	}
	return env(values)
}

func TestLoadNeedsDatabaseURL(t *testing.T) {
	_, err := config.Load(valid(map[string]string{"DATABASE_URL": ""}))
	if err == nil || !strings.Contains(err.Error(), "DATABASE_URL") {
		t.Fatalf("got %v, want an error naming DATABASE_URL", err)
	}
}

func TestLoadDefaults(t *testing.T) {
	c, err := config.Load(valid(nil))
	if err != nil {
		t.Fatal(err)
	}
	want := config.Config{
		Port:           "8080",
		DatabaseURL:    "postgres://db",
		AppEnv:         "production",
		JWTSigningKey:  signingKey,
		GoogleClientID: "client.apps.example",
		TestLogin:      false,
	}
	if c != want {
		t.Fatalf("got %+v, want %+v", c, want)
	}
}

func TestLoadRejectsUnknownAppEnv(t *testing.T) {
	for value, ok := range map[string]bool{
		"production": true, "development": true, "test": true, "prod": false, "Production": false,
	} {
		_, err := config.Load(valid(map[string]string{"APP_ENV": value}))
		if (err == nil) != ok {
			t.Errorf("APP_ENV=%s: got error %v, want accepted=%v", value, err, ok)
		}
	}
}

func TestLoadNeedsALongEnoughSigningKey(t *testing.T) {
	for _, key := range []string{"", "short", signingKey[:31]} {
		for _, appEnv := range []string{"production", "development", "test"} {
			_, err := config.Load(valid(map[string]string{"JWT_SIGNING_KEY": key, "APP_ENV": appEnv}))
			if err == nil || !strings.Contains(err.Error(), "JWT_SIGNING_KEY") {
				t.Errorf("key of %d bytes, APP_ENV=%s: got %v, want an error naming JWT_SIGNING_KEY", len(key), appEnv, err)
			}
		}
	}
}

func TestLoadNeedsGoogleClientIDOnlyInProduction(t *testing.T) {
	_, err := config.Load(valid(map[string]string{"GOOGLE_CLIENT_ID": ""}))
	if err == nil || !strings.Contains(err.Error(), "GOOGLE_CLIENT_ID") {
		t.Fatalf("production: got %v, want an error naming GOOGLE_CLIENT_ID", err)
	}
	for _, appEnv := range []string{"development", "test"} {
		c, err := config.Load(valid(map[string]string{"GOOGLE_CLIENT_ID": "", "APP_ENV": appEnv}))
		if err != nil || c.GoogleClientID != "" {
			t.Errorf("APP_ENV=%s: got %+v %v, want it to load without a client ID", appEnv, c, err)
		}
	}
}

func TestLoadTestLogin(t *testing.T) {
	for _, tc := range []struct {
		appEnv, value string
		want, ok      bool
	}{
		{"test", "true", true, true},
		{"development", "true", true, true},
		{"test", "false", false, true},
		{"test", "", false, true},
		{"production", "false", false, true},
		{"production", "true", false, false},
		{"test", "yes", false, false},
		{"test", "TRUE", false, false},
	} {
		c, err := config.Load(valid(map[string]string{"APP_ENV": tc.appEnv, "TEST_LOGIN": tc.value}))
		if (err == nil) != tc.ok || c.TestLogin != tc.want {
			t.Errorf("APP_ENV=%s TEST_LOGIN=%q: got %v %v, want TestLogin=%v accepted=%v",
				tc.appEnv, tc.value, c.TestLogin, err, tc.want, tc.ok)
		}
	}
}

func TestLoadRefusesTestLoginInProduction(t *testing.T) {
	_, err := config.Load(valid(map[string]string{"TEST_LOGIN": "true"}))
	if err == nil || !strings.Contains(err.Error(), "TEST_LOGIN") {
		t.Fatalf("got %v, want an error naming TEST_LOGIN", err)
	}
}

func TestLoadTrustProxy(t *testing.T) {
	for value, want := range map[string]bool{"": false, "false": false, "true": true} {
		c, err := config.Load(valid(map[string]string{"TRUST_PROXY": value}))
		if err != nil || c.TrustProxy != want {
			t.Errorf("TRUST_PROXY=%q: got %v %v, want %v", value, c.TrustProxy, err, want)
		}
	}
	if _, err := config.Load(valid(map[string]string{"TRUST_PROXY": "yes"})); err == nil {
		t.Error("TRUST_PROXY=yes was accepted")
	}
}

func TestPreviewMode(t *testing.T) {
	for value, want := range map[string]bool{"": false, "live": false, "fixtures": true} {
		c, err := config.Load(valid(map[string]string{"APP_ENV": "test", "PREVIEW_MODE": value}))
		if err != nil || c.PreviewFixtures != want {
			t.Errorf("PREVIEW_MODE=%q: got %v %v, want %v", value, c.PreviewFixtures, err, want)
		}
	}
	for _, env := range []map[string]string{
		{"APP_ENV": "test", "PREVIEW_MODE": "off"},
		{"APP_ENV": "production", "PREVIEW_MODE": "fixtures"},
	} {
		if _, err := config.Load(valid(env)); err == nil {
			t.Errorf("%v was accepted", env)
		}
	}
}

func TestLoadPushIdentity(t *testing.T) {
	fake := "bG9jYWwtb25seS1mYWtlLXB1c2gta2V5LW5vdHJlYWw" // gitleaks:allow
	c, err := config.Load(valid(map[string]string{"VAPID_PRIVATE_KEY": fake, "VAPID_SUBJECT": "https://threadlink.example"}))
	if err != nil || c.PushIdentity == nil {
		t.Fatalf("got %+v %v", c.PushIdentity, err)
	}
	for _, changes := range []map[string]string{
		{"VAPID_PRIVATE_KEY": fake},
		{"VAPID_PRIVATE_KEY": "nope", "VAPID_SUBJECT": "https://threadlink.example"},
	} {
		if _, err := config.Load(valid(changes)); err == nil || !strings.Contains(err.Error(), "VAPID") {
			t.Errorf("%v: got %v", changes, err)
		}
	}
}

func TestLoadRefusesAnEmptyListOfEmails(t *testing.T) {
	for value, ok := range map[string]bool{"": true, "maya@example.com": true, " , ": false} {
		if _, err := config.Load(valid(map[string]string{"ALLOWED_EMAILS": value})); (err == nil) != ok {
			t.Errorf("%q: got %v", value, err)
		}
	}
	if _, err := config.Load(valid(map[string]string{"ALERT_WEBHOOK_URL": "http://hooks.example/secret"})); err == nil || strings.Contains(err.Error(), "secret") {
		t.Errorf("got %v", err)
	}
}
