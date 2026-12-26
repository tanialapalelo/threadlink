// Command api runs the ThreadLink API.
//
//	api               apply migrations, then serve
//	api -healthcheck  exit 0 if the API on this machine is healthy
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"

	"threadlink/api/internal/auth"
	"threadlink/api/internal/config"
	"threadlink/api/internal/db"
	"threadlink/api/internal/previews"
	"threadlink/api/internal/safehttp"
	"threadlink/api/internal/server"
	"threadlink/api/internal/spaces"
)

const (
	startupTimeout  = 10 * time.Second
	shutdownTimeout = 10 * time.Second
)

// version is set at build time: -ldflags "-X main.version=<commit>".
var version = "dev"

func main() {
	healthcheck := flag.Bool("healthcheck", false, "ask the running API if it is healthy")
	flag.Parse()

	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg, err := config.Load(os.Getenv)
	if err == nil {
		if *healthcheck {
			err = checkHealth(cfg.Port)
		} else {
			ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
			defer stop()
			err = run(ctx, cfg, log)
		}
	}
	if err != nil {
		log.Error("api stopped", "error", err)
		os.Exit(1)
	}
}

func run(ctx context.Context, cfg config.Config, log *slog.Logger) error {
	// First, because Migrate has no time limit of its own.
	startCtx, cancel := context.WithTimeout(ctx, startupTimeout)
	defer cancel()
	conn, err := db.Connect(startCtx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer func() { _ = conn.Close() }()
	if err := db.Migrate(cfg.DatabaseURL); err != nil {
		return err
	}

	// Without a client ID, Google sign-in is off; config allows that only
	// outside production.
	var google auth.GoogleVerifier
	if cfg.GoogleClientID != "" {
		google = auth.NewGoogleVerifier(cfg.GoogleClientID)
	}
	authService := auth.NewService(auth.NewRepository(conn), []byte(cfg.JWTSigningKey), google)

	requireUser := auth.RequireUser([]byte(cfg.JWTSigningKey))

	fetcher := previews.NewWebFetcher(safehttp.NewClient())
	if cfg.PreviewFixtures {
		fetcher = previews.NewFixtures()
	}

	srv := &http.Server{
		Addr: net.JoinHostPort("", cfg.Port),
		Handler: server.New(server.Deps{
			DB: conn, Version: version, Log: log,
			Auth: auth.NewHandler(authService, cfg.TestLogin, log),
			Routes: func(r chi.Router) {
				spaces.Routes(spaces.NewService(conn), requireUser, spaces.Options{TrustProxy: cfg.TrustProxy}, log)(r)
				previews.Routes(previews.NewService(conn, fetcher), requireUser, log)(r)
			},
		}),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}

	failed := make(chan error, 1)
	go func() { failed <- srv.ListenAndServe() }()
	log.Info("api started", "port", cfg.Port, "env", cfg.AppEnv, "version", version,
		"google_sign_in", google != nil, "test_login", cfg.TestLogin)

	select {
	case err := <-failed:
		return fmt.Errorf("serve: %w", err)
	case <-ctx.Done():
	}

	log.Info("api stopping")
	stopCtx, cancelStop := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancelStop()
	if err := srv.Shutdown(stopCtx); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return fmt.Errorf("shut down: %w", err)
	}
	return nil
}

func checkHealth(port string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://127.0.0.1:"+port+"/health", nil)
	if err != nil {
		return err
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("health answered %d", res.StatusCode)
	}
	return nil
}
