package app_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"threadlink/api/internal/apitest"
)

// The writes a closed space still accepts. Anything else must answer 409.
var allowedWhenClosed = map[string]int{
	"DELETE /links/{linkID}/note": 200,
	"DELETE /links/{linkID}":      204,
	"POST /leave":                 204,
}

// Every route under /spaces/{spaceID} is taken from the router itself, so a
// route added later is covered without anyone remembering to.
func spaceRoutes(t *testing.T, a *apitest.API) [][2]string {
	t.Helper()
	routes, ok := a.App.Handler.(chi.Routes)
	if !ok {
		t.Fatal("the handler does not list its routes")
	}
	var found [][2]string
	err := chi.Walk(routes, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		if rest, inside := strings.CutPrefix(route, "/spaces/{spaceID}"); inside {
			found = append(found, [2]string{method, strings.TrimSuffix(rest, "/")})
		} else if strings.Contains(route, "{spaceID}") || strings.HasPrefix(route, "/spaces/") {
			t.Errorf("%s %s is a space route outside the membership check", method, route)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(found) < 10 {
		t.Fatalf("only %d space routes found", len(found))
	}
	return found
}

func fill(route string) string {
	return strings.NewReplacer("{linkID}", apitest.ID(1), "{tagID}", apitest.ID(2)).Replace(route)
}

// tagged puts tag 2 on link 1.
func tagged(a *apitest.API, space string) {
	a.T.Helper()
	a.Exec(`INSERT INTO tags (id, space_id, name) VALUES ($1, $2, 'private tag')`, apitest.ID(2), space)
	a.Exec(`INSERT INTO link_tags (link_id, tag_id) VALUES ($1, $2)`, apitest.ID(1), apitest.ID(2))
}

func TestEverySpaceRouteHidesFromOutsiders(t *testing.T) {
	a := apitest.New(t)
	alya, outsider := a.SignIn("Alya"), a.SignIn("Outsider")
	space := a.Space(alya)
	own := a.Space(outsider)
	a.Send(alya, space, 1, "https://example.com/private", "secret")
	tagged(a, space)

	for _, route := range spaceRoutes(t, a) {
		method, path := route[0], fill(route[1])
		if strings.Contains(path, "{") {
			t.Fatalf("%s: tell fill() about this parameter", path)
		}
		real := a.Want(a.Call(method, "/spaces/"+space+path, outsider, `{}`), 404, "not_found")
		for _, other := range []string{"00000000-0000-0000-0000-000000000000", "not-an-id"} {
			if res := a.Call(method, "/spaces/"+other+path, outsider, `{}`); res.Raw != real.Raw || res.Status != 404 {
				t.Errorf("%s %s: a space that exists answers %q, one that doesn't %d %q", method, path, real.Raw, res.Status, res.Raw)
			}
		}
		// Through their own space, somebody else's link or tag is not there either.
		if strings.Contains(route[1], "ID}") {
			a.Want(a.Call(method, "/spaces/"+own+path, outsider, `{"text":"x","name":"x"}`), 404, "not_found")
		}
		a.Want(a.Call(method, "/spaces/"+space+path, "", `{}`), 401, "signed_out")
	}
	// Nothing of that changed the link.
	if res := a.Want(a.Call("GET", "/spaces/"+space+"/links/"+apitest.ID(1), alya, ""), 200, ""); !strings.Contains(res.Raw, "secret") || !strings.Contains(res.Raw, "private tag") {
		t.Fatalf("got %s", res.Raw)
	}
}

func TestAClosedSpaceIsReadOnly(t *testing.T) {
	a := apitest.New(t)
	alya := a.SignIn("Alya")
	space := a.Space(alya)
	a.Send(alya, space, 1, "https://example.com/", "note")
	tagged(a, space)
	a.Exec(`UPDATE spaces SET closed_at = now() WHERE id = $1`, space)

	routes := spaceRoutes(t, a)
	for _, route := range routes {
		method, path := route[0], "/spaces/"+space+fill(route[1])
		if _, allowed := allowedWhenClosed[method+" "+route[1]]; allowed {
			continue
		}
		res := a.Call(method, path, alya, `{"name":"x","text":"x"}`)
		if method == http.MethodGet {
			a.Want(res, 200, "")
		} else {
			a.Want(res, 409, "space_closed")
		}
	}
	for _, key := range []string{"DELETE /links/{linkID}/note", "DELETE /links/{linkID}", "POST /leave"} {
		method, route, _ := strings.Cut(key, " ")
		a.Want(a.Call(method, "/spaces/"+space+fill(route), alya, ""), allowedWhenClosed[key], "")
	}
}

func TestLimits(t *testing.T) {
	a := apitest.New(t)
	alya, budi := a.SignIn("Alya"), a.SignIn("Budi")
	const body = `{"links":true,"notes":true,"quiet":false,"quiet_from":"22:00","quiet_until":"07:00","timezone":"UTC"}`
	for range 120 {
		a.Want(a.Call("PUT", "/notifications", alya, body), 200, "")
	}
	a.Want(a.Call("PUT", "/notifications", alya, body), 429, "too_many_tries")
	// Reading goes on, and so does the other person.
	res := a.Want(a.Call("GET", "/notifications", alya, ""), 200, "")
	a.Want(a.Call("PUT", "/notifications", budi, body), 200, "")
	if res.Header.Get("X-Content-Type-Options") != "nosniff" || !strings.Contains(res.Header.Get("Content-Security-Policy"), "default-src 'none'") {
		t.Errorf("headers: %v", res.Header)
	}

	space := a.Space(budi)
	for range 60 {
		a.Want(a.Call("GET", "/spaces/"+space+"/links?q=a", budi, ""), 200, "")
	}
	a.Want(a.Call("GET", "/spaces/"+space+"/links?q=a", budi, ""), 429, "too_many_tries")
	a.Want(a.Call("GET", "/spaces/"+space+"/links", budi, ""), 200, "")

	for range 58 {
		a.SignIn("Alya")
	}
	a.Want(a.Call("POST", "/auth/test-login", "", `{"name":"Alya"}`), 429, "too_many_tries")
}
