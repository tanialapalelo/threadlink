package refreshtoken_test

import (
    "context"
    "testing"
    "time"

    "threadlink/api/internal/refreshtoken"
    "threadlink/api/internal/testdb"
    "threadlink/api/internal/user"
)

func TestCreateFindRevoke(t *testing.T) {
    tx := testdb.BeginTx(t)
    ctx := context.Background()

    u, err := user.NewRepository(tx).Create(ctx, "sub-1", "a@example.com", "Ada")
    if err != nil {
        t.Fatalf("setup user: %v", err)
    }

    repo := refreshtoken.NewRepository(tx)
    expiresAt := time.Now().Add(30 * 24 * time.Hour)

    if err := repo.Create(ctx, u.ID, "hash-abc", expiresAt); err != nil {
        t.Fatalf("Create: %v", err)
    }

    found, err := repo.FindValidByHash(ctx, "hash-abc")
    if err != nil {
        t.Fatalf("FindValidByHash: %v", err)
    }
    if found.UserID != u.ID {
        t.Fatalf("got UserID %s, want %s", found.UserID, u.ID)
    }

    if err := repo.Revoke(ctx, "hash-abc"); err != nil {
        t.Fatalf("Revoke: %v", err)
    }

    _, err = repo.FindValidByHash(ctx, "hash-abc")

    if err != refreshtoken.ErrNotFound {
        t.Fatalf("after revoke, got %v, want refreshtoken.ErrNotFound", err)
    }
}