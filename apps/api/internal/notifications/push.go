package notifications

import (
	"context"
	"crypto/ecdh"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	webpush "github.com/SherClockHolmes/webpush-go"
)

// How long a push service keeps a message for a device that is off, in seconds.
const timeToLive = 24 * 60 * 60

var (
	// errGone means the browser no longer wants messages at this address.
	errGone = errors.New("device is gone")
	// errLater means the push service may take it on another try.
	errLater = errors.New("push service did not take it now")
)

// Identity is who this server is to the push services (VAPID).
type Identity struct {
	private string
	public  string
	subject string // how a push service can reach the maintainer
}

// ParseIdentity reads the private half, 32 bytes in base64url. subject is an
// https address or an email address.
func ParseIdentity(private, subject string) (*Identity, error) {
	raw, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(private, "="))
	if err != nil {
		return nil, errors.New("not base64url")
	}
	parsed, err := ecdh.P256().NewPrivateKey(raw)
	if err != nil {
		return nil, errors.New("not a P-256 private key")
	}
	if !strings.HasPrefix(subject, "https://") && !strings.Contains(subject, "@") {
		return nil, errors.New("the contact is neither an https address nor an email address")
	}
	return &Identity{
		private: base64.RawURLEncoding.EncodeToString(raw),
		public:  base64.RawURLEncoding.EncodeToString(parsed.PublicKey().Bytes()),
		subject: strings.TrimPrefix(subject, "mailto:"),
	}, nil
}

// Message is what the service worker of the web app receives.
type Message struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	Page  string `json:"page"` // opened by a tap
	Tag   string `json:"tag"`  // a second message with the same tag replaces the first
}

type device struct {
	endpoint, p256dh, auth string
}

// send returns errGone when the device should be forgotten. Its other errors
// leave out the address, which works like a password.
func send(ctx context.Context, client *http.Client, from *Identity, d device, m Message) error {
	body, err := json.Marshal(m)
	if err != nil {
		return fmt.Errorf("write message: %w", err)
	}
	res, err := webpush.SendNotificationWithContext(ctx, body,
		&webpush.Subscription{Endpoint: d.endpoint, Keys: webpush.Keys{P256dh: d.p256dh, Auth: d.auth}},
		&webpush.Options{
			HTTPClient: client, TTL: timeToLive,
			Subscriber: from.subject, VAPIDPublicKey: from.public, VAPIDPrivateKey: from.private,
		})
	if err != nil {
		return errLater
	}
	defer func() { _ = res.Body.Close() }()
	switch {
	case res.StatusCode == http.StatusNotFound || res.StatusCode == http.StatusGone:
		return errGone
	case res.StatusCode == http.StatusTooManyRequests || res.StatusCode >= 500:
		return errLater
	case res.StatusCode >= 300:
		return fmt.Errorf("push service answered %d", res.StatusCode)
	}
	return nil
}
