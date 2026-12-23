// Package config reads every setting from the environment, once, at startup.
package config

import (
	"errors"
	"fmt"
)

// Config holds the API's settings.
type Config struct {
	Port        string
	DatabaseURL string
	AppEnv      string // production, development or test
}

// Load reads the settings through getenv. AppEnv defaults to production, so a
// forgotten setting is the safe one.
func Load(getenv func(string) string) (Config, error) {
	c := Config{
		Port:        withDefault(getenv("PORT"), "8080"),
		DatabaseURL: getenv("DATABASE_URL"),
		AppEnv:      withDefault(getenv("APP_ENV"), "production"),
	}
	if c.DatabaseURL == "" {
		return Config{}, errors.New("DATABASE_URL is not set")
	}
	switch c.AppEnv {
	case "production", "development", "test":
	default:
		return Config{}, fmt.Errorf("APP_ENV is %q, want production, development or test", c.AppEnv)
	}
	return c, nil
}

func withDefault(value, fallback string) string {
	if value == "" {
		return fallback
	}
	return value
}
