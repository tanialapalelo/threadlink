package spaces

import (
	"net"
	"net/http"
	"sync"
	"time"

	"threadlink/api/internal/server"
)

const (
	lookupsPerWindow = 10
	lookupWindow     = time.Minute
)

// limiter counts requests per client address. It counts in memory, so each
// copy of the API has its own count.
type limiter struct {
	mu    sync.Mutex
	since time.Time
	count map[string]int
}

// allow counts one request and reports whether it is within the limit.
func (l *limiter) allow(address string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	// Everyone starts again together, so old addresses never pile up.
	if now.Sub(l.since) >= lookupWindow {
		l.since, l.count = now, map[string]int{}
	}
	if l.count[address] >= lookupsPerWindow {
		return false
	}
	l.count[address]++
	return true
}

func (l *limiter) middleware(trustProxy bool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !l.allow(clientAddress(r, trustProxy), time.Now()) {
				w.Header().Set("Retry-After", "60")
				server.WriteError(w, http.StatusTooManyRequests, "too_many_tries", "Too many tries. Wait a minute and try again.")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func clientAddress(r *http.Request, trustProxy bool) string {
	if trustProxy {
		if ip := r.Header.Get("X-Real-IP"); ip != "" {
			return ip
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
