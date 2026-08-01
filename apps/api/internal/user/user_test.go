package user_test

import (
    "context"
    "testing"

    "threadlink/api/internal/testdb"
    "threadlink/api/internal/user"
)

func TestCreateAndFindByGoogleSub(t *testing.T) {
    tx := testdb.BeginTx(t)
    repo := user.NewRepository(tx)
    ctx := context.Background()

    created, err := repo.Create(ctx, "google-sub-123", "a@example.com", "Ada")
    if err != nil {
        t.Fatalf("Create: %v", err)
    }
    if created.ID == "" {
        t.Fatal("Create: expected a generated ID")
    }

    found, err := repo.FindByGoogleSub(ctx, "google-sub-123")
    if err != nil {
        t.Fatalf("FindByGoogleSub: %v", err)
    }
    if found.Email != "a@example.com" || found.Name != "Ada" {
        t.Fatalf("FindByGoogleSub: got %+v, want email a@example.com name Ada", found)
    }
}

func TestFindByGoogleSubNotFound(t *testing.T) {
    tx := testdb.BeginTx(t)
    repo := user.NewRepository(tx)

    _, err := repo.FindByGoogleSub(context.Background(), "does-not-exist")
    if err != user.ErrNotFound {
            t.Fatalf("got %v, want user.ErrNotFound", err)
    }
}