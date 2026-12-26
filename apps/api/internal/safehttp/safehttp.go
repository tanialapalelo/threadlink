// Package safehttp makes requests to addresses that came from a user, without
// letting them reach this server's own network.
//
// The address is checked when the connection is made, after the name has been
// looked up. A name that points inside, or changes between a check and the
// connection, is refused too, and so is every redirect.
package safehttp

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"syscall"
	"time"
)

const (
	// Timeout covers one request with its redirects and its body.
	Timeout = 5 * time.Second
	// MaxBody is how much of a body is read.
	MaxBody = 1 << 20

	maxRedirects = 3
)

// ErrBlocked means the address is not on the public internet, or not http(s)
// on its usual port.
var ErrBlocked = errors.New("address is not allowed")

// Outside the ranges that netip knows by itself.
var blocked = prefixes(
	"0.0.0.0/8",       // this network
	"100.64.0.0/10",   // shared by providers, also used by private networks
	"192.0.0.0/24",    // protocol assignments
	"192.0.2.0/24",    // documentation
	"192.88.99.0/24",  // old 6to4 relays
	"198.18.0.0/15",   // benchmarks
	"198.51.100.0/24", // documentation
	"203.0.113.0/24",  // documentation
	"240.0.0.0/4",     // reserved, and broadcast
	"2001::/23",       // protocol assignments, and Teredo, which can carry an IPv4 address
	"2001:db8::/32",   // documentation
	"2002::/16",       // 6to4, which carries an IPv4 address
	"3fff::/20",       // documentation
)

// Every public IPv6 address is in here. Leaves out NAT64 (64:ff9b::/96) and
// the other ways to write an IPv4 address.
var publicIPv6 = netip.MustParsePrefix("2000::/3")

func prefixes(list ...string) []netip.Prefix {
	out := make([]netip.Prefix, len(list))
	for i, p := range list {
		out[i] = netip.MustParsePrefix(p)
	}
	return out
}

// check refuses an address that is not public, and any port but 80 and 443.
func check(address netip.AddrPort) error {
	ip := address.Addr().Unmap()
	if port := address.Port(); port != 80 && port != 443 {
		return fmt.Errorf("%w: port %d", ErrBlocked, port)
	}
	if !ip.IsGlobalUnicast() || ip.IsPrivate() || (ip.Is6() && !publicIPv6.Contains(ip)) {
		return ErrBlocked
	}
	for _, p := range blocked {
		if p.Contains(ip) {
			return ErrBlocked
		}
	}
	return nil
}

// NewClient returns a client that only reaches public addresses.
func NewClient() *http.Client {
	return newClient(check)
}

func newClient(check func(netip.AddrPort) error) *http.Client {
	dialer := &net.Dialer{
		Timeout: Timeout,
		// Runs for each address right before connecting to it.
		ControlContext: func(_ context.Context, _, address string, _ syscall.RawConn) error {
			to, err := netip.ParseAddrPort(address)
			if err != nil {
				return ErrBlocked
			}
			return check(to)
		},
	}
	return &http.Client{
		Timeout: Timeout,
		Transport: &http.Transport{
			// No proxy from the environment: it would connect for us, unchecked.
			Proxy:                  nil,
			DialContext:            dialer.DialContext,
			ForceAttemptHTTP2:      true,
			TLSHandshakeTimeout:    Timeout,
			ResponseHeaderTimeout:  Timeout,
			MaxResponseHeaderBytes: 64 << 10,
			MaxIdleConns:           20,
			IdleConnTimeout:        30 * time.Second,
		},
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) > maxRedirects {
				return errors.New("too many redirects")
			}
			if req.URL.Scheme != "http" && req.URL.Scheme != "https" {
				return ErrBlocked
			}
			return nil
		},
	}
}

// ReadBody reads at most MaxBody bytes; the rest is left out.
func ReadBody(res *http.Response) ([]byte, error) {
	body, err := io.ReadAll(io.LimitReader(res.Body, MaxBody))
	if err != nil {
		return nil, fmt.Errorf("read body: %w", err)
	}
	return body, nil
}
