package previews

import (
	"context"
	"net/url"
)

// fixtures answers from this list, so tests and QA never call other sites.
// Any other address gives nothing, as a site without a preview does.
type fixtures struct{}

// NewFixtures returns a Fetcher that stays on this machine.
func NewFixtures() Fetcher { return fixtures{} }

func (fixtures) Fetch(_ context.Context, u *url.URL) (Found, error) {
	return map[string]Found{
		"https://www.youtube.com/watch?v=pixar": {Title: "How Pixar builds a world in 90 seconds"},
		"https://kyotojournal.com/november":     {Title: "Kyoto in November, a slow itinerary", Type: TypeArticle},
		"https://open.spotify.com/episode/cafe": {Title: "The quiet economics of cafes"},
	}[u.String()], nil
}
