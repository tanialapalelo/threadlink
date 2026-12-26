package previews

import (
	"errors"
	"net/url"
	"strings"
	"unicode"

	"golang.org/x/net/idna"
)

const maxURLLength = 2048

// ErrBadURL means the text is not a web address we accept.
var ErrBadURL = errors.New("not a web address")

// ParseURL accepts http and https addresses. The host comes back in lowercase
// ASCII, so a name that only looks like another one can be told apart.
func ParseURL(raw string) (*url.URL, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" || len(raw) > maxURLLength || strings.ContainsFunc(raw, unicode.IsControl) {
		return nil, ErrBadURL
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Opaque != "" {
		return nil, ErrBadURL
	}
	// "https://google.com@evil.example" opens evil.example.
	if u.User != nil || u.Hostname() == "" {
		return nil, ErrBadURL
	}
	if !strings.Contains(u.Host, "[") { // not an IPv6 address
		host := strings.ToLower(u.Hostname())
		// Browsers open names such as my_site.example.com, which the strict
		// rules for other alphabets refuse.
		if strings.Trim(host, "abcdefghijklmnopqrstuvwxyz0123456789.-_") != "" {
			if host, err = idna.Lookup.ToASCII(host); err != nil {
				return nil, ErrBadURL
			}
		}
		if port := u.Port(); port != "" {
			host += ":" + port
		}
		u.Host = host
	}
	if len(u.String()) > maxURLLength {
		return nil, ErrBadURL
	}
	return u, nil
}

// Domain is the host people recognise, without "www.".
func Domain(u *url.URL) string {
	return strings.TrimPrefix(u.Hostname(), "www.")
}

// on reports whether the address is at domain or below it.
func on(u *url.URL, domain string) bool {
	host := u.Hostname()
	return host == domain || strings.HasSuffix(host, "."+domain)
}

// What a link can be.
const (
	TypeVideo   = "video"
	TypeReel    = "reel"
	TypePodcast = "podcast"
	TypeArticle = "article"
	TypeImage   = "image"
	TypeLink    = "link"
)

// typeByAddress knows the type of some links without asking the site.
func typeByAddress(u *url.URL) string {
	path := u.EscapedPath()
	switch {
	case on(u, "youtube.com") && strings.HasPrefix(path, "/shorts/"),
		on(u, "instagram.com") && (strings.Contains(path, "/reel/") || strings.HasPrefix(path, "/reels/")),
		on(u, "facebook.com") && strings.HasPrefix(path, "/reel/"),
		on(u, "tiktok.com"):
		return TypeReel
	case on(u, "youtube.com") && (path == "/watch" || strings.HasPrefix(path, "/live/")),
		on(u, "youtu.be"), on(u, "vimeo.com"):
		return TypeVideo
	case on(u, "open.spotify.com") && (strings.Contains(path, "/episode/") || strings.Contains(path, "/show/")),
		on(u, "podcasts.apple.com"):
		return TypePodcast
	}
	return TypeLink
}

// typeByGraph reads the Open Graph type.
func typeByGraph(graphType string) string {
	switch graphType = strings.ToLower(graphType); {
	case strings.HasPrefix(graphType, "video"):
		return TypeVideo
	case graphType == "article" || strings.HasPrefix(graphType, "article:"):
		return TypeArticle
	}
	return TypeLink
}
