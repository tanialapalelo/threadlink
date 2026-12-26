package stats_test

import (
	"strings"
	"testing"

	"threadlink/api/internal/apitest"
	"threadlink/api/internal/stats"
)

func TestStats(t *testing.T) {
	a := apitest.New(t)
	alya, budi, citra := a.SignIn("Alya"), a.SignIn("Budi"), a.SignIn("Citra")
	read := func(want stats.Stats) {
		t.Helper()
		got, err := stats.Read(t.Context(), a.DB)
		if err != nil || got != want {
			t.Fatalf("got %+v %v, want %+v", got, err, want)
		}
	}
	read(stats.Stats{People: 3})

	pair := a.Space(alya, budi)
	a.Space(citra)
	const plain = "https://example.com/a"
	a.Send(alya, pair, 1, plain, "hello")
	a.Send(budi, pair, 2, plain, "")
	read(stats.Stats{People: 3, Spaces: 2, Pairs: 1, ActiveSpaces: 1, Links: 2, Notes: 1, LinksThisWeek: 2})

	// Last week both sent one, this week only one of them did.
	a.Exec(`UPDATE links SET created_at = now() - interval '10 days'`)
	a.Exec(`UPDATE notes SET created_at = now() - interval '10 days'`)
	a.Send(alya, pair, 3, plain, "")
	read(stats.Stats{People: 3, Spaces: 2, Pairs: 1, ActiveSpaces: 1, Links: 3, Notes: 1, LinksThisWeek: 1})
	a.Send(budi, pair, 4, plain, "")
	last := stats.Stats{People: 3, Spaces: 2, Pairs: 1, ActiveSpaces: 1, ReturningPairs: 1, Links: 4, Notes: 1, LinksThisWeek: 2}
	read(last)

	var out strings.Builder
	if err := last.Print(&out); err != nil || !strings.Contains(out.String(), "Links per active space, 7 days  2.0") {
		t.Fatalf("got %s %v", out.String(), err)
	}
	if err := (stats.Stats{}).Print(&out); err != nil {
		t.Fatal(err)
	}
}
