package main

import (
	"context"
	"log/slog"
	"net"
	"testing"
	"time"

	"threadlink/api/internal/config"
)

// A database that accepts the connection and then says nothing, like a
// firewall that drops packets.
func TestRunStopsWhileDatabaseIsSilent(t *testing.T) {
	silent, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = silent.Close() }()

	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	cfg := config.Config{Port: "0", DatabaseURL: "postgres://u:p@" + silent.Addr().String() + "/x?sslmode=disable"}

	stopped := make(chan error, 1)
	go func() { stopped <- run(ctx, cfg, slog.New(slog.DiscardHandler)) }()
	select {
	case err := <-stopped:
		if err == nil {
			t.Fatal("got no error, want one about the database")
		}
	case <-time.After(3 * time.Second):
		t.Fatal("the API ignored the stop signal while waiting for the database")
	}
}
