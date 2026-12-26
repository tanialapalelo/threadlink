// Command api runs the ThreadLink API.
//
//	api               apply migrations, then serve
//	api stats         print how much ThreadLink is used
//	api -push-key     print a new VAPID_PRIVATE_KEY for notifications
//	api -healthcheck  exit 0 if the API on this machine is healthy
package main

import (
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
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

	"threadlink/api/internal/alerts"
	"threadlink/api/internal/app"
	"threadlink/api/internal/auth"
	"threadlink/api/internal/config"
	"threadlink/api/internal/db"
	"threadlink/api/internal/previews"
	"threadlink/api/internal/safehttp"
	"threadlink/api/internal/stats"
)

const (
	startupTimeout  = 10 * time.Second
	shutdownTimeout = 10 * time.Second
)

// version is set at build time: -ldflags "-X main.version=<commit>".
var version = "dev"

func main() {
	healthcheck := flag.Bool("healthcheck", false, "ask the running API if it is healthy")
	pushKey := flag.Bool("push-key", false, "print a new VAPID_PRIVATE_KEY for notifications")
	flag.Parse()

	if *pushKey {
		private, err := ecdh.P256().GenerateKey(rand.Reader)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		fmt.Println(base64.RawURLEncoding.EncodeToString(private.Bytes()))
		return
	}

	out := slog.NewJSONHandler(os.Stdout, nil)
	log := slog.New(out)
	alertsSent := func() {}
	cfg, err := config.Load(os.Getenv)
	if err == nil {
		switch {
		case *healthcheck:
			err = checkHealth(cfg.Port)
		case flag.Arg(0) == "stats":
			err = printStats(cfg.DatabaseURL)
		case flag.NArg() > 0:
			err = fmt.Errorf("unknown command %q", flag.Arg(0))
		default:
			if cfg.AlertWebhookURL != "" {
				alerting := alerts.New(out, cfg.AlertWebhookURL, version)
				log, alertsSent = slog.New(alerting), alerting.Wait
			}
			ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
			defer stop()
			err = run(ctx, cfg, log)
		}
	}
	if err != nil {
		log.Error("api stopped", "error", err)
		alertsSent()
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
	outside := safehttp.NewClient()
	fetcher := previews.NewWebFetcher(outside)
	if cfg.PreviewFixtures {
		fetcher = previews.NewFixtures()
	}
	api := app.New(conn, cfg, app.Outside{Google: google, Previews: fetcher, Push: outside}, version, log)

	srv := &http.Server{
		Addr:              net.JoinHostPort("", cfg.Port),
		Handler:           api.Handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}

	jobsCtx, stopJobs := context.WithCancel(ctx)
	defer stopJobs()
	jobsDone := make(chan struct{})
	go func() {
		defer close(jobsDone)
		api.Jobs.Run(jobsCtx)
	}()
	go api.Clean(jobsCtx)

	failed := make(chan error, 1)
	go func() { failed <- srv.ListenAndServe() }()
	log.Info("api started", "port", cfg.Port, "env", cfg.AppEnv, "version", version,
		"google_sign_in", google != nil, "test_login", cfg.TestLogin, "closed", cfg.AllowedEmails != "",
		"notifications", cfg.PushIdentity != nil, "alerts", cfg.AlertWebhookURL != "")
	if cfg.AppEnv == "production" && !cfg.TrustProxy {
		log.Warn("TRUST_PROXY is off: behind a proxy, everyone shares one limit")
	}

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
	select {
	case <-jobsDone:
	case <-stopCtx.Done(): // a job cut off here is done again after the restart
	}
	return nil
}

func printStats(databaseURL string) error {
	ctx, cancel := context.WithTimeout(context.Background(), startupTimeout)
	defer cancel()
	conn, err := db.Connect(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer func() { _ = conn.Close() }()
	s, err := stats.Read(ctx, conn)
	if err != nil {
		return err
	}
	return s.Print(os.Stdout)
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
