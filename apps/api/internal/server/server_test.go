package server_test

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"threadlink/api/internal/server"
	"threadlink/api/internal/testdb"
)

func get(t *testing.T, h http.Handler, path string) (int, map[string]string) {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	if got := rec.Header().Get("Content-Type"); got != "application/json" {
		t.Errorf("Content-Type: got %q", got)
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("body %q: %v", rec.Body.String(), err)
	}
	return rec.Code, body
}

func TestHealthOK(t *testing.T) {
	h := server.New(server.Deps{DB: testdb.New(t), Version: "abc123", Log: slog.New(slog.DiscardHandler)})
	code, body := get(t, h, "/health")
	want := map[string]string{"status": "ok", "database": "up", "version": "abc123"}
	if code != http.StatusOK || !reflect.DeepEqual(body, want) {
		t.Fatalf("got %d %v, want 200 %v", code, body, want)
	}
}

func TestHealthWhenDatabaseIsDown(t *testing.T) {
	conn := testdb.New(t)
	_ = conn.Close()
	h := server.New(server.Deps{DB: conn, Version: "abc123", Log: slog.New(slog.DiscardHandler)})
	code, body := get(t, h, "/health")
	want := map[string]string{"status": "degraded", "database": "down", "version": "abc123"}
	if code != http.StatusServiceUnavailable || !reflect.DeepEqual(body, want) {
		t.Fatalf("got %d %v, want 503 %v", code, body, want)
	}
}

func TestUnknownPathIsJSON404(t *testing.T) {
	h := server.New(server.Deps{Log: slog.New(slog.DiscardHandler)})
	code, body := get(t, h, "/nope")
	if code != http.StatusNotFound || body["error"] != "not_found" || body["message"] == "" {
		t.Fatalf("got %d %v", code, body)
	}
}

func TestWrongMethodIsJSON405(t *testing.T) {
	h := server.New(server.Deps{Log: slog.New(slog.DiscardHandler)})
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/health", nil))
	if rec.Code != http.StatusMethodNotAllowed || !strings.Contains(rec.Body.String(), "method_not_allowed") {
		t.Fatalf("got %d %s", rec.Code, rec.Body)
	}
}

func TestPanicBecomes500(t *testing.T) {
	var logs bytes.Buffer
	h := server.Recover(slog.New(slog.NewJSONHandler(&logs, nil)))(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic("private detail")
	}))
	code, body := get(t, h, "/x")
	if code != http.StatusInternalServerError || body["error"] != "internal" {
		t.Fatalf("got %d %v", code, body)
	}
	if strings.Contains(body["message"], "private detail") {
		t.Fatal("the response shows the panic text")
	}
	if !strings.Contains(logs.String(), "private detail") {
		t.Fatal("the panic was not logged")
	}
}
