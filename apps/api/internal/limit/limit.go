// Package limit counts requests and turns away the ones over a limit. It
// counts in memory, so each copy of the API has its own count.
package limit

import (
	"net"
	"net/http"
	"net/netip"
	"sync"
	"time"

	"threadlink/api/internal/server"
)

// Limiter allows a number of requests per key in each window of time.
type Limiter struct {
	max    int
	window time.Duration

	mu    sync.Mutex
	since time.Time
	count map[string]int
}

// New allows max requests per key in each window.
func New(max int, window time.Duration) *Limiter {
	return &Limiter{max: max, window: window}
}

// allow counts one request and reports whether it is within the limit.
func (l *Limiter) allow(key string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	// Everyone starts again together, so old keys never pile up.
	if now.Sub(l.since) >= l.window {
		l.since, l.count = now, map[string]int{}
	}
	if l.count[key] >= l.max {
		return false
	}
	l.count[key]++
	return true
}

// By counts requests by what key returns for them.
func (l *Limiter) By(key func(*http.Request) string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !l.allow(key(r), time.Now()) {
				w.Header().Set("Retry-After", "60")
				server.WriteError(w, http.StatusTooManyRequests, "too_many_tries", "Too many tries. Wait a minute and try again.")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// Address is the client's address, for By. With trustProxy it comes from
// X-Real-IP, which is only safe behind a proxy that sets it.
func Address(trustProxy bool) func(*http.Request) string { return address(trustProxy, 64) }

// WideAddress is like Address, but counts a whole /48 as one: a company or a
// server can have all of that, and with it 65,536 of the smaller ones.
func WideAddress(trustProxy bool) func(*http.Request) string { return address(trustProxy, 48) }

func address(trustProxy bool, bits int) func(*http.Request) string {
	return func(r *http.Request) string {
		if trustProxy {
			if ip := r.Header.Get("X-Real-IP"); ip != "" {
				return network(ip, bits)
			}
		}
		host, _, err := net.SplitHostPort(r.RemoteAddr)
		if err != nil {
			host = r.RemoteAddr
		}
		return network(host, bits)
	}
}

// network is what a limit is counted by: an IPv4 address, or the first bits of
// an IPv6 one, because one connection usually has a whole /64.
func network(address string, bits int) string {
	ip, err := netip.ParseAddr(address)
	if err != nil || ip.Unmap().Is4() {
		return address
	}
	prefix, err := ip.Prefix(bits)
	if err != nil {
		return address
	}
	return prefix.String()
}
