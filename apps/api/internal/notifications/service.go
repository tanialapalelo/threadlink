// Package notifications tells people about a new link or note in their spaces,
// on the devices where they asked for it.
package notifications

import (
	"context"
	"crypto/ecdh"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"
	_ "time/tzdata" // the timezones, for a server without them

	"threadlink/api/internal/db"
	"threadlink/api/internal/jobs"
)

const (
	// Job is the kind of job that Notify does.
	Job = "notify"

	maxDevices = 10
	// sendTimeout is for all devices of a person together. Other jobs wait.
	sendTimeout = 8 * time.Second
	clock       = "15:04"
)

// What can go wrong, apart from the database.
var (
	ErrNoUser = errors.New("no such person")
	ErrBad    = errors.New("not valid")
)

// About is what happened.
type About string

// The two things people hear about.
const (
	NewLink About = "link"
	NewNote About = "note"
)

// Event is something one person did on a link.
type Event struct {
	About   About  `json:"about"`
	SpaceID string `json:"space_id"`
	LinkID  string `json:"link_id"`
	NoteID  string `json:"note_id,omitempty"`
	ActorID string `json:"actor_id"`
	// ToID is empty in what happened, and set in the job for one person that
	// is made from it.
	ToID string `json:"to_id,omitempty"`
}

// Tell stores a job that notifies the people it is for. Pass the transaction of
// the change itself.
func Tell(ctx context.Context, q db.Querier, e Event) error {
	return jobs.Add(ctx, q, Job, e)
}

// Settings is what a person wants to hear about.
type Settings struct {
	Links      bool   `json:"links"`
	Notes      bool   `json:"notes"`
	Quiet      bool   `json:"quiet"`
	QuietFrom  string `json:"quiet_from"`
	QuietUntil string `json:"quiet_until"`
	Timezone   string `json:"timezone"`
}

// Status is the settings, with what a browser needs to ask for messages.
type Status struct {
	Settings
	// PublicKey is empty when this server sends no notifications.
	PublicKey string `json:"public_key"`
}

// Service holds the rules for notifications.
type Service struct {
	db     *sql.DB
	from   *Identity // nil turns sending off
	client *http.Client
	log    *slog.Logger
	now    func() time.Time
}

// NewService sends through client, which must be the safe one: the addresses
// come from browsers.
func NewService(conn *sql.DB, from *Identity, client *http.Client, log *slog.Logger) *Service {
	return &Service{db: conn, from: from, client: client, log: log, now: time.Now}
}

func (s *Service) repo() repository { return repository{s.db} }

// Status returns the person's settings.
func (s *Service) Status(ctx context.Context, userID string) (Status, error) {
	settings, err := s.repo().settings(ctx, userID)
	if err != nil {
		return Status{}, err
	}
	status := Status{Settings: settings}
	if s.from != nil {
		status.PublicKey = s.from.public
	}
	return status, nil
}

// Change stores all of the settings.
func (s *Service) Change(ctx context.Context, userID string, n Settings) (Status, error) {
	for _, t := range []string{n.QuietFrom, n.QuietUntil} {
		if _, err := time.Parse(clock, t); err != nil || len(t) != len(clock) {
			return Status{}, ErrBad
		}
	}
	if _, err := zone(n.Timezone); err != nil {
		return Status{}, ErrBad
	}
	if err := s.repo().putSettings(ctx, userID, n); err != nil {
		return Status{}, err
	}
	return s.Status(ctx, userID)
}

// zone refuses the names that mean "wherever the server is".
func zone(name string) (*time.Location, error) {
	if name == "" || name == "Local" || len(name) > 64 {
		return nil, ErrBad
	}
	return time.LoadLocation(name)
}

// pushHosts are the push services of the browsers there are. Any other address
// did not come from a browser.
var pushHosts = []string{
	"fcm.googleapis.com",        // Chrome, Edge, Android
	"push.services.mozilla.com", // Firefox
	"push.apple.com",            // Safari
	"notify.windows.com",        // Edge on Windows
}

func isPushHost(host string) bool {
	return slices.ContainsFunc(pushHosts, func(known string) bool {
		return host == known || strings.HasSuffix(host, "."+known)
	})
}

// AddDevice lets a browser receive messages. The oldest is dropped when a
// person has too many.
func (s *Service) AddDevice(ctx context.Context, userID, endpoint, p256dh, auth string) error {
	if s.from == nil {
		return ErrBad // the settings said so, without a public key
	}
	u, err := url.Parse(endpoint)
	if err != nil || u.Scheme != "https" || !isPushHost(u.Hostname()) || u.User != nil || len(endpoint) > 1024 || !printable(endpoint) {
		return ErrBad
	}
	point, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(p256dh, "="))
	if err != nil {
		return ErrBad
	}
	if _, err := ecdh.P256().NewPublicKey(point); err != nil {
		return ErrBad
	}
	if secret, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(auth, "=")); err != nil || len(secret) != 16 {
		return ErrBad
	}
	return s.repo().addDevice(ctx, userID, device{endpoint, p256dh, auth}, s.from.public, maxDevices)
}

func printable(text string) bool {
	return !strings.ContainsFunc(text, func(r rune) bool { return r <= ' ' || r > '~' })
}

// RemoveDevice stops messages to a browser of this person.
func (s *Service) RemoveDevice(ctx context.Context, userID, endpoint string) error {
	if !printable(endpoint) {
		return ErrBad
	}
	return s.repo().removeDevice(ctx, userID, endpoint)
}

// Notify is the job for an event. First it makes a job for each person who
// should hear about it, so one that fails is tried again without repeating the
// others. Only if the API stops right after making them can they come twice.
// Such a job sends the message to that person's devices. Messages in quiet hours are
// dropped: the unseen mark covers them.
func (s *Service) Notify(ctx context.Context, payload json.RawMessage, _ bool) error {
	if s.from == nil {
		return nil
	}
	var e Event
	if err := json.Unmarshal(payload, &e); err != nil {
		return fmt.Errorf("read event: %w", err)
	}
	if e.ToID == "" {
		return s.fanOut(ctx, e)
	}
	to, err := s.repo().recipient(ctx, e)
	if errors.Is(err, sql.ErrNoRows) {
		return nil // somebody left, or the link is gone
	}
	if err != nil {
		return err
	}
	settings, err := s.repo().settings(ctx, e.ToID)
	if errors.Is(err, ErrNoUser) {
		return nil
	}
	if err != nil {
		return err
	}
	if (e.About == NewLink && !settings.Links) || (e.About == NewNote && !settings.Notes) || settings.isQuiet(s.now()) {
		return nil
	}
	devices, err := s.repo().devices(ctx, e.ToID, s.from.public)
	if err != nil {
		return err
	}

	errs := make([]error, len(devices))
	sendCtx, cancel := context.WithTimeout(ctx, sendTimeout)
	defer cancel()
	var wg sync.WaitGroup
	for i, d := range devices {
		wg.Go(func() { errs[i] = send(sendCtx, s.client, s.from, d, to.message(e)) })
	}
	wg.Wait()

	later := 0
	for i, err := range errs {
		if errors.Is(err, errGone) {
			err = s.repo().removeDevice(ctx, e.ToID, devices[i].endpoint)
		}
		if err != nil {
			s.log.Warn("notification not sent", "error", err)
		}
		if errors.Is(err, errLater) {
			later++
		}
	}
	// Trying again repeats it on the devices that have it. Only worth it if
	// none does.
	if later > 0 && later == len(devices) {
		return errLater
	}
	return nil
}

func (s *Service) fanOut(ctx context.Context, e Event) error {
	people, err := s.repo().audience(ctx, e)
	if err != nil || len(people) == 0 {
		return err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback() }() // does nothing after Commit
	for _, id := range people {
		e.ToID = id
		if err := Tell(ctx, tx, e); err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}

// isQuiet reports whether at falls in the quiet hours, which may pass
// midnight.
func (s Settings) isQuiet(at time.Time) bool {
	if !s.Quiet {
		return false
	}
	where, err := zone(s.Timezone)
	if err != nil {
		where = time.UTC
	}
	now := at.In(where).Format(clock)
	if s.QuietFrom <= s.QuietUntil {
		return now >= s.QuietFrom && now < s.QuietUntil
	}
	return now >= s.QuietFrom || now < s.QuietUntil
}

type recipient struct {
	actorName string
	spaceName string
	title     string // of the link, or its domain
}

func (r recipient) message(e Event) Message {
	name, _, _ := strings.Cut(strings.TrimSpace(r.actorName), " ")
	did := " sent a link to "
	if e.About == NewNote {
		did = " added a note in "
	}
	return Message{Title: name + did + r.spaceName, Body: r.title, Page: "/spaces/" + e.SpaceID + "/links/" + e.LinkID, Tag: string(e.About) + "-" + e.LinkID}
}
