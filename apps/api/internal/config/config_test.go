package config_test

import (
	"strings"
	"testing"

	"threadlink/api/internal/config"
)

func env(values map[string]string) func(string) string {
	return func(key string) string { return values[key] }
}

func TestLoadNeedsDatabaseURL(t *testing.T) {
	_, err := config.Load(env(nil))
	if err == nil || !strings.Contains(err.Error(), "DATABASE_URL") {
		t.Fatalf("got %v, want an error naming DATABASE_URL", err)
	}
}

func TestLoadDefaults(t *testing.T) {
	c, err := config.Load(env(map[string]string{"DATABASE_URL": "postgres://db"}))
	if err != nil {
		t.Fatal(err)
	}
	want := config.Config{Port: "8080", DatabaseURL: "postgres://db", AppEnv: "production"}
	if c != want {
		t.Fatalf("got %+v, want %+v", c, want)
	}
}

func TestLoadRejectsUnknownAppEnv(t *testing.T) {
	for value, ok := range map[string]bool{
		"production": true, "development": true, "test": true, "prod": false, "Production": false,
	} {
		_, err := config.Load(env(map[string]string{"DATABASE_URL": "postgres://db", "APP_ENV": value}))
		if (err == nil) != ok {
			t.Errorf("APP_ENV=%s: got error %v, want accepted=%v", value, err, ok)
		}
	}
}
