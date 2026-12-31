package spaces_test

import (
	"fmt"
	"sync"
	"testing"

	"threadlink/api/internal/apitest"
	"threadlink/api/internal/links"
	"threadlink/api/internal/spaces"
)

func rows(a *apitest.API, table string) int {
	a.T.Helper()
	var n int
	if err := a.DB.QueryRow(`SELECT count(*) FROM ` + table).Scan(&n); err != nil {
		a.T.Fatal(err)
	}
	return n
}

func TestLeavingKeepsTheSpaceForTheOthers(t *testing.T) {
	a := apitest.New(t)
	alya, budi := a.SignIn("Alya Putri"), a.SignIn("Budi")
	id := a.Space(alya, budi)
	path := "/spaces/" + id
	a.Send(alya, id, 1, "https://example.com", "from alya")

	a.Want(a.Call("POST", path+"/leave", alya, ""), 204, "")
	a.Want(a.Call("GET", path+"/links", alya, ""), 404, "not_found")
	a.Want(a.Call("POST", path+"/leave", alya, ""), 404, "not_found")

	// Everything stays, also who sent it, and the space goes on.
	space := apitest.Read[spaces.Space](a, a.Want(a.Call("GET", path, budi, ""), 200, ""))
	if len(space.Members) != 1 || !space.Members[0].Owner {
		t.Fatalf("got %+v", space)
	}
	page := apitest.Read[links.Page](a, a.Want(a.Call("GET", path+"/links", budi, ""), 200, ""))
	if len(page.Links) != 1 || page.Links[0].Sender.Name != "Alya Putri" || len(page.Links[0].Notes) != 1 {
		t.Fatalf("got %+v", page)
	}
	a.Send(budi, id, 2, "https://example.com", "from budi")

	// Alya comes back through the invite and finds everything.
	a.Want(a.Call("POST", "/invites/"+space.Invite.Code+"/accept", alya, ""), 200, "")
	page = apitest.Read[links.Page](a, a.Want(a.Call("GET", path+"/links", alya, ""), 200, ""))
	if len(page.Links) != 2 || page.Unseen != 0 {
		t.Fatalf("what was sent before joining counts as unseen: %+v", page)
	}

	a.Want(a.Call("POST", path+"/leave", alya, ""), 204, "")
	a.Want(a.Call("POST", path+"/leave", budi, ""), 204, "")
	if n := rows(a, "links"); n != 0 {
		t.Fatalf("%d links are left", n)
	}
}

func TestBothLeavingAtOnceLeavesNothing(t *testing.T) {
	a := apitest.New(t)
	alya, budi := a.SignIn("Alya"), a.SignIn("Budi")
	for range 5 {
		id := a.Space(alya, budi)
		var wg sync.WaitGroup
		for _, token := range []string{alya, budi} {
			wg.Go(func() {
				if res := a.Call("POST", "/spaces/"+id+"/leave", token, ""); res.Status != 204 {
					t.Errorf("got %d %s", res.Status, res.Raw)
				}
			})
		}
		wg.Wait()
		if n := rows(a, "spaces"); n != 0 {
			t.Fatalf("%d spaces are left", n)
		}
	}
}

func TestDeletingAnAccount(t *testing.T) {
	a := apitest.New(t)
	alya, budi, citra := a.SignIn("Alya"), a.SignIn("Budi"), a.SignIn("Citra")
	// A space Alya has left, one with Budi, and one alone.
	old := a.Space(alya, citra)
	a.Send(alya, old, 1, "https://example.com", "old")
	a.Want(a.Call("POST", "/spaces/"+old+"/leave", alya, ""), 204, "")
	id := a.Space(alya, budi)
	a.Space(alya)
	a.Send(alya, id, 2, "https://example.com", "hers")
	a.Send(budi, id, 3, "https://example.com", "his")
	for _, body := range [][2]string{{budi, "2"}, {alya, "3"}} {
		n := int(body[1][0] - '0')
		a.Want(a.Call("POST", "/spaces/"+id+"/links/"+apitest.ID(n)+"/notes", body[0], fmt.Sprintf(`{"id":%q,"text":"reply"}`, apitest.ID(10+n))), 200, "")
	}

	a.Want(a.Call("DELETE", "/me", alya, ""), 204, "")

	page := apitest.Read[links.Page](a, a.Want(a.Call("GET", "/spaces/"+id+"/links", budi, ""), 200, ""))
	if len(page.Links) != 1 || page.Links[0].ID != apitest.ID(3) || len(page.Links[0].Notes) != 1 || page.Links[0].Notes[0].Text != "his" {
		t.Fatalf("what Budi has left: %+v", page)
	}
	space := apitest.Read[spaces.Space](a, a.Want(a.Call("GET", "/spaces/"+id, budi, ""), 200, ""))
	if len(space.Members) != 1 || !space.Members[0].Owner {
		t.Fatalf("got %+v", space)
	}
	if n := rows(a, "spaces"); n != 2 {
		t.Fatalf("%d spaces are left", n)
	}
	if page := apitest.Read[links.Page](a, a.Want(a.Call("GET", "/spaces/"+old+"/links", citra, ""), 200, "")); len(page.Links) != 0 {
		t.Fatalf("her link is still in the old space: %+v", page)
	}

	// The access token outlives the account for a few minutes, but opens nothing.
	a.Want(a.Call("GET", "/me", alya, ""), 401, "signed_out")
	a.Want(a.Call("POST", "/spaces", alya, `{"name":"x"}`), 401, "signed_out")
	a.Want(a.Call("DELETE", "/me", alya, ""), 401, "signed_out")
	a.Want(a.Call("POST", "/link-previews", alya, `{"url":"https://example.com"}`), 401, "signed_out")
	var sessions int
	if err := a.DB.QueryRow(`SELECT count(*) FROM refresh_tokens t LEFT JOIN users u ON u.id = t.user_id WHERE u.name IS DISTINCT FROM 'Budi' AND u.name IS DISTINCT FROM 'Citra'`).Scan(&sessions); err != nil || sessions != 0 {
		t.Fatalf("%d sessions are left, %v", sessions, err)
	}
}

func TestDeletingAnAccountWithoutASpace(t *testing.T) {
	a := apitest.New(t)
	alya := a.SignIn("Alya")
	a.Want(a.Call("DELETE", "/me", alya, ""), 204, "")
	if n := rows(a, "users"); n != 0 {
		t.Fatalf("%d people are left", n)
	}
}
