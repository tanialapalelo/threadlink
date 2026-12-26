package safehttp

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
)

func TestOnlyPublicAddresses(t *testing.T) {
	for _, address := range []string{
		"127.0.0.1:80", "127.9.9.9:443", "0.0.0.0:80", "10.1.2.3:80", "172.17.0.2:443", "192.168.1.1:80",
		"169.254.169.254:80", "100.64.0.1:80", "100.127.255.254:443", "224.0.0.1:80", "255.255.255.255:80",
		"192.0.0.8:80", "198.18.0.1:80", "240.0.0.1:80",
		"[::1]:80", "[::]:80", "[fe80::1]:80", "[fc00::1]:443", "[fd12:3456::1]:80", "[ff02::1]:80", "[fec0::1]:80",
		"[::ffff:127.0.0.1]:80", "[::ffff:10.0.0.1]:80", "[::ffff:169.254.169.254]:80", "[::ffff:100.64.0.1]:80",
		"[::127.0.0.1]:80", "[64:ff9b::7f00:1]:80", "[2002:7f00:1::]:80", "[2001:0:1::1]:80",
		// Public, but not a web port.
		"93.184.216.34:22", "93.184.216.34:5432", "[2606:4700::1111]:8080",
	} {
		if err := check(netip.MustParseAddrPort(address)); !errors.Is(err, ErrBlocked) {
			t.Errorf("%s: got %v, want blocked", address, err)
		}
	}
	for _, address := range []string{"93.184.216.34:80", "8.8.8.8:443", "172.32.0.1:80", "100.128.0.1:443", "[2606:4700::1111]:443"} {
		if err := check(netip.MustParseAddrPort(address)); err != nil {
			t.Errorf("%s: got %v, want allowed", address, err)
		}
	}
}

func get(t *testing.T, c *http.Client, url string) (*http.Response, error) {
	t.Helper()
	res, err := c.Get(url)
	if err == nil {
		t.Cleanup(func() { _ = res.Body.Close() })
	}
	return res, err
}

func TestAServerOnThisMachineIsNeverReached(t *testing.T) {
	reached := false
	srv := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { reached = true }))
	defer srv.Close()
	port := srv.URL[strings.LastIndex(srv.URL, ":"):]
	// An address, a name that is looked up, and other ways to write 127.0.0.1.
	for _, host := range []string{"127.0.0.1", "localhost", "[::ffff:127.0.0.1]", "0.0.0.0"} {
		if _, err := get(t, NewClient(), "http://"+host+port); err == nil {
			t.Errorf("%s: no error", host)
		}
	}
	if reached {
		t.Fatal("the server was reached")
	}
}

// Allows the test's own server, and nothing else on this machine.
func clientFor(srv *httptest.Server) *http.Client {
	own := netip.MustParseAddrPort(srv.Listener.Addr().String())
	return newClient(func(a netip.AddrPort) error {
		if a == own {
			return nil
		}
		return check(a)
	})
}

func TestARedirectInsideIsRefused(t *testing.T) {
	reached := false
	inside := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { reached = true }))
	defer inside.Close()
	for _, target := range []string{inside.URL, "http://169.254.169.254/latest/meta-data", "file:///etc/passwd", "ftp://example.com/"} {
		srv := httptest.NewServer(http.RedirectHandler(target, http.StatusFound))
		_, err := get(t, clientFor(srv), srv.URL)
		srv.Close()
		if !errors.Is(err, ErrBlocked) {
			t.Errorf("redirect to %s: got %v, want blocked", target, err)
		}
	}
	if reached {
		t.Fatal("the server behind the redirect was reached")
	}
}

func TestAtMostThreeRedirects(t *testing.T) {
	hops := 0
	stopAfter := 3
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if hops < stopAfter {
			hops++
			http.Redirect(w, r, "/again", http.StatusFound)
		}
	}))
	defer srv.Close()
	if _, err := get(t, clientFor(srv), srv.URL); err != nil {
		t.Fatalf("three redirects: %v", err)
	}
	hops, stopAfter = 0, 4
	if _, err := get(t, clientFor(srv), srv.URL); err == nil {
		t.Fatal("four redirects were followed")
	}
}

func TestALongBodyIsCut(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write(make([]byte, 3*MaxBody))
	}))
	defer srv.Close()
	res, err := get(t, clientFor(srv), srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	body, err := ReadBody(res)
	if err != nil || len(body) != MaxBody {
		t.Fatalf("got %d bytes and %v", len(body), err)
	}
}
