package previews

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime"
	"net/http"
	"net/url"
	"strings"
	"unicode"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"golang.org/x/net/html/charset"

	"threadlink/api/internal/safehttp"
)

const (
	maxTitleLength = 300
	userAgent      = "Mozilla/5.0 (compatible; ThreadLink/1.0; link preview)"
)

// Found is what a site says about a link. Everything may be empty.
type Found struct {
	Title        string
	ThumbnailURL string
	Type         string
}

// Fetcher asks a site about a link. An error means that trying again later
// may help; a site with nothing to say is not an error.
type Fetcher interface {
	Fetch(ctx context.Context, u *url.URL) (Found, error)
}

type webFetcher struct {
	client *http.Client
}

// NewWebFetcher asks the real sites. client must be the safe one: the
// addresses come from users.
func NewWebFetcher(client *http.Client) Fetcher {
	return webFetcher{client}
}

func (f webFetcher) Fetch(ctx context.Context, u *url.URL) (Found, error) {
	endpoint := oEmbedFor(u)
	if endpoint == "" {
		return f.page(ctx, u)
	}
	got, embedErr := f.oEmbed(ctx, endpoint, u)
	if embedErr == nil && got.Title != "" {
		return got, nil
	}
	// No reason to give up yet: the page may still answer.
	got, err := f.page(ctx, u)
	if err == nil && got.Title == "" {
		// If oEmbed only failed for now, "nothing" is not the final answer.
		err = embedErr
	}
	return got, err
}

// answered is an error for a status that may be better next time.
func answered(status int) error {
	if status == http.StatusTooManyRequests || status >= 500 {
		return fmt.Errorf("site answered %d", status)
	}
	return nil
}

// oEmbedFor returns the public oEmbed address for the sites that have one.
func oEmbedFor(u *url.URL) string {
	switch {
	case on(u, "youtube.com"), on(u, "youtu.be"):
		return "https://www.youtube.com/oembed"
	case on(u, "open.spotify.com"):
		return "https://open.spotify.com/oembed"
	case on(u, "tiktok.com"):
		return "https://www.tiktok.com/oembed"
	}
	return ""
}

func (f webFetcher) get(ctx context.Context, address string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, fmt.Errorf("make request: %w", err)
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5")
	req.Header.Set("Accept-Language", "en,*;q=0.5")
	return f.client.Do(req)
}

func (f webFetcher) oEmbed(ctx context.Context, endpoint string, u *url.URL) (Found, error) {
	res, err := f.get(ctx, endpoint+"?"+url.Values{"url": {u.String()}, "format": {"json"}}.Encode())
	if err != nil {
		return Found{}, err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		return Found{}, answered(res.StatusCode)
	}
	body, err := safehttp.ReadBody(res)
	if err != nil {
		return Found{}, err
	}
	var data struct {
		Title        string `json:"title"`
		ThumbnailURL string `json:"thumbnail_url"`
	}
	if err := json.Unmarshal(body, &data); err != nil {
		return Found{}, fmt.Errorf("read oembed: %w", err)
	}
	return Found{Title: cleanTitle(data.Title), ThumbnailURL: imageURL(u, data.ThumbnailURL)}, nil
}

func (f webFetcher) page(ctx context.Context, u *url.URL) (Found, error) {
	res, err := f.get(ctx, u.String())
	if err != nil {
		return Found{}, err
	}
	defer func() { _ = res.Body.Close() }()
	if res.StatusCode != http.StatusOK {
		// Refused or gone is final: asking again gives the same.
		return Found{}, answered(res.StatusCode)
	}
	contentType := res.Header.Get("Content-Type")
	mediaType, _, _ := mime.ParseMediaType(contentType)
	switch {
	case strings.HasPrefix(mediaType, "image/"):
		return Found{ThumbnailURL: imageURL(u, u.String()), Type: TypeImage}, nil
	case mediaType != "" && mediaType != "text/html" && mediaType != "application/xhtml+xml":
		return Found{}, nil
	}
	body, err := safehttp.ReadBody(res)
	if err != nil {
		return Found{}, err
	}
	reader, err := charset.NewReader(bytes.NewReader(body), contentType)
	if err != nil {
		reader = bytes.NewReader(body)
	}
	// Relative pictures are relative to where the redirects ended.
	return readPage(html.NewTokenizer(reader), res.Request.URL), nil
}

// readPage takes the title, picture and type from the page's meta tags.
func readPage(z *html.Tokenizer, base *url.URL) Found {
	meta := map[string]string{}
	title := ""
	for {
		switch z.Next() {
		case html.ErrorToken: // also the end
			return fromMeta(meta, title, base)
		case html.StartTagToken, html.SelfClosingTagToken:
			token := z.Token()
			switch token.DataAtom {
			case atom.Meta:
				key, content := "", ""
				for _, a := range token.Attr {
					switch a.Key {
					case "property", "name":
						key = strings.ToLower(a.Val)
					case "content":
						content = strings.TrimSpace(a.Val)
					}
				}
				if key != "" && content != "" && meta[key] == "" {
					meta[key] = content
				}
			case atom.Title:
				// The first one only: pictures drawn in the page have titles too.
				if title == "" && z.Next() == html.TextToken {
					title = z.Token().Data
				}
			}
		}
	}
}

func fromMeta(meta map[string]string, title string, base *url.URL) Found {
	first := func(keys ...string) string {
		for _, k := range keys {
			if meta[k] != "" {
				return meta[k]
			}
		}
		return ""
	}
	if t := first("og:title", "twitter:title"); t != "" {
		title = t
	}
	return Found{
		Title:        cleanTitle(title),
		ThumbnailURL: imageURL(base, first("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src")),
		Type:         typeByGraph(meta["og:type"]),
	}
}

// cleanTitle puts a title on one line of a sensible length.
func cleanTitle(title string) string {
	title = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return ' '
		}
		// Invisible marks that change the direction of the text around them.
		if unicode.Is(unicode.Bidi_Control, r) {
			return -1
		}
		return r
	}, strings.ToValidUTF8(title, ""))
	title = strings.Join(strings.Fields(title), " ")
	if runes := []rune(title); len(runes) > maxTitleLength {
		title = strings.TrimSpace(string(runes[:maxTitleLength-1])) + "…"
	}
	return title
}

// imageURL returns an https picture on a public name, or nothing. The other
// person's browser loads it, so it must not point into their own network.
func imageURL(base *url.URL, raw string) string {
	if raw == "" {
		return ""
	}
	ref, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	u, err := ParseURL(base.ResolveReference(ref).String())
	if err != nil || u.Scheme != "https" || u.Port() != "" {
		return ""
	}
	host := u.Hostname()
	last := host[strings.LastIndex(host, ".")+1:]
	if last == host || strings.Trim(last, "0123456789") == "" || strings.HasPrefix(last, "0x") || strings.Contains(host, ":") {
		return ""
	}
	switch last {
	case "local", "localhost", "internal", "lan", "home", "arpa", "corp", "intranet", "private":
		return "" // names inside a home or an office
	}
	return u.String()
}
