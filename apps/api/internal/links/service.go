// Package links holds what two people send each other: the links, what each of
// them wrote about one, and which ones have been seen.
package links

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"threadlink/api/internal/jobs"
	"threadlink/api/internal/previews"
	"threadlink/api/internal/spaces"
)

const (
	// PreviewJob fills in the preview of a link that was sent without one.
	PreviewJob = "preview"

	pageSize      = 30
	maxNoteLength = 1000
)

// What can go wrong, apart from the database and the errors of spaces.
var (
	ErrNotFound = errors.New("no such link")
	ErrBadURL   = previews.ErrBadURL
	ErrBadNote  = errors.New("note is too long")
	ErrBadInput = errors.New("not valid")
	ErrTakenID  = errors.New("another link has this ID")
)

// Link is a link as one of the two people sees it.
type Link struct {
	ID             string    `json:"id"`
	URL            string    `json:"url"`
	Title          string    `json:"title"`
	ThumbnailURL   string    `json:"thumbnail_url"`
	Domain         string    `json:"domain"`
	Type           string    `json:"type"`
	PreviewPending bool      `json:"preview_pending"`
	Mine           bool      `json:"mine"`   // sent by the person asking
	Unseen         bool      `json:"unseen"` // sent to them, and not opened yet
	CreatedAt      time.Time `json:"created_at"`
	Notes          []Note    `json:"notes"` // the sender's first
}

// Note is what one of the two wrote about a link.
type Note struct {
	Mine bool   `json:"mine"`
	Text string `json:"text"`
}

// Page is part of a list, newest first.
type Page struct {
	Links []Link `json:"links"`
	// Next asks for the page after this one. Nil on the last page.
	Next   *string `json:"next"`
	Unseen int     `json:"unseen"` // in the whole space
}

// Filter says which links to list.
type Filter struct {
	Unseen bool
	Cursor string
}

// NewLink is a link to send.
type NewLink struct {
	ID   string
	URL  string
	Note string
}

// Service holds the rules for links and notes. Callers have checked that the
// person is a member of the space.
type Service struct {
	db       *sql.DB
	previews *previews.Service
}

// NewService works on db, and takes previews from p.
func NewService(db *sql.DB, p *previews.Service) *Service {
	return &Service{db: db, previews: p}
}

func (s *Service) repo() repository { return repository{s.db} }

// inTx runs fn in one transaction, and keeps its changes only if it succeeds.
func (s *Service) inTx(ctx context.Context, fn func(repository) error) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback() }() // does nothing after Commit
	if err := fn(repository{tx}); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}

// Version changes whenever anything in the space does.
func (s *Service) Version(ctx context.Context, spaceID string) (string, error) {
	changed, err := s.repo().changedAt(ctx, spaceID)
	return strconv.FormatInt(changed.UnixMicro(), 36), err
}

// List returns one page of the space's links.
func (s *Service) List(ctx context.Context, spaceID, userID string, f Filter) (Page, error) {
	after, err := parseCursor(f.Cursor)
	if err != nil {
		return Page{}, err
	}
	links, err := s.repo().list(ctx, spaceID, userID, f, after, pageSize+1)
	if err != nil {
		return Page{}, err
	}
	page := Page{Links: links}
	if len(links) > pageSize {
		page.Links = links[:pageSize]
		last := page.Links[pageSize-1]
		next := cursor{last.CreatedAt, last.ID}.String()
		page.Next = &next
	}
	page.Unseen, err = s.repo().countUnseen(ctx, spaceID, userID)
	return page, err
}

// Get returns one link.
func (s *Service) Get(ctx context.Context, spaceID, userID, linkID string) (Link, error) {
	return s.repo().get(ctx, spaceID, userID, linkID)
}

// Add sends a link. Sending the same ID again returns the link that is there.
func (s *Service) Add(ctx context.Context, spaceID, userID string, n NewLink) (Link, error) {
	if !spaces.IsID(n.ID) {
		return Link{}, ErrBadInput
	}
	u, err := previews.ParseURL(n.URL)
	if err != nil {
		return Link{}, err
	}
	note, err := cleanNote(n.Note)
	if err != nil {
		return Link{}, err
	}
	// Usually the person has just seen the preview, so it is remembered.
	preview, complete, err := s.previews.Known(ctx, u)
	if err != nil {
		return Link{}, err
	}

	var link Link
	err = s.inTx(ctx, func(r repository) error {
		if err := spaces.Touch(ctx, r.db, spaceID); err != nil {
			return err
		}
		added, err := r.insert(ctx, spaceID, userID, n.ID, preview, !complete)
		if err != nil {
			return err
		}
		if !added {
			link, err = r.get(ctx, spaceID, userID, n.ID)
			if errors.Is(err, ErrNotFound) || (err == nil && !link.Mine) {
				return ErrTakenID
			}
			return err
		}
		if note != "" {
			if err := r.putNote(ctx, n.ID, userID, note); err != nil {
				return err
			}
		}
		if !complete {
			if err := jobs.Add(ctx, r.db, PreviewJob, previewJob{spaceID, n.ID}); err != nil {
				return err
			}
		}
		link, err = r.get(ctx, spaceID, userID, n.ID)
		return err
	})
	return link, err
}

// Delete removes a link this person sent, with everything on it.
func (s *Service) Delete(ctx context.Context, spaceID, userID, linkID string) error {
	return s.inTx(ctx, func(r repository) error {
		if err := spaces.TouchClosed(ctx, r.db, spaceID); err != nil {
			return err
		}
		return r.delete(ctx, spaceID, userID, linkID)
	})
}

// See records that this person opened a link. Their own links are never unseen.
func (s *Service) See(ctx context.Context, spaceID, userID, linkID string) error {
	// Without this, opening a link again would tell the other person's app that
	// something changed.
	link, err := s.repo().get(ctx, spaceID, userID, linkID)
	if err != nil || !link.Unseen {
		return err
	}
	return s.inTx(ctx, func(r repository) error {
		if err := spaces.Touch(ctx, r.db, spaceID); err != nil {
			return err
		}
		return r.see(ctx, spaceID, userID, linkID)
	})
}

// WriteNote stores this person's note on a link. An empty one removes it.
func (s *Service) WriteNote(ctx context.Context, spaceID, userID, linkID, text string) (Link, error) {
	text, err := cleanNote(text)
	if err != nil {
		return Link{}, err
	}
	return s.changeNote(ctx, spaceID, userID, linkID, text, spaces.Touch)
}

// DeleteNote removes this person's note. It also works in a closed space.
func (s *Service) DeleteNote(ctx context.Context, spaceID, userID, linkID string) (Link, error) {
	return s.changeNote(ctx, spaceID, userID, linkID, "", spaces.TouchClosed)
}

func (s *Service) changeNote(ctx context.Context, spaceID, userID, linkID, text string, touch touchFunc) (Link, error) {
	var link Link
	err := s.inTx(ctx, func(r repository) error {
		if err := touch(ctx, r.db, spaceID); err != nil {
			return err
		}
		if _, err := r.get(ctx, spaceID, userID, linkID); err != nil {
			return err
		}
		var err error
		if text == "" {
			err = r.deleteNote(ctx, linkID, userID)
		} else {
			err = r.putNote(ctx, linkID, userID, text)
		}
		if err != nil {
			return err
		}
		link, err = r.get(ctx, spaceID, userID, linkID)
		return err
	})
	return link, err
}

type previewJob struct {
	SpaceID string `json:"space_id"`
	LinkID  string `json:"link_id"`
}

// FillPreview is the job that finishes a link sent before its preview was
// ready. On the last try it settles for the domain.
func (s *Service) FillPreview(ctx context.Context, payload json.RawMessage, last bool) error {
	var job previewJob
	if err := json.Unmarshal(payload, &job); err != nil {
		return fmt.Errorf("read job: %w", err)
	}
	address, err := s.repo().address(ctx, job.SpaceID, job.LinkID)
	if errors.Is(err, ErrNotFound) {
		return nil // deleted meanwhile
	}
	if err != nil {
		return err
	}
	u, err := url.Parse(address)
	if err != nil {
		return fmt.Errorf("read address: %w", err)
	}
	preview, err := s.previews.Find(ctx, u)
	if err != nil && !last {
		return err
	}
	return s.inTx(ctx, func(r repository) error {
		if err := spaces.TouchClosed(ctx, r.db, job.SpaceID); errors.Is(err, spaces.ErrNotFound) {
			return nil
		} else if err != nil {
			return err
		}
		return r.setPreview(ctx, job.LinkID, preview)
	})
}

// cleanNote keeps line breaks and drops other control characters.
func cleanNote(text string) (string, error) {
	text = strings.ReplaceAll(text, "\r\n", "\n")
	text = strings.TrimSpace(strings.Map(func(r rune) rune {
		if r != '\n' && r != '\t' && unicode.IsControl(r) {
			return -1
		}
		return r
	}, text))
	if utf8.RuneCountInString(text) > maxNoteLength {
		return "", ErrBadNote
	}
	return text, nil
}

// cursor is the last link of a page. The next page starts after it.
type cursor struct {
	at time.Time
	id string
}

func (c cursor) String() string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.FormatInt(c.at.UnixMicro(), 10) + "." + c.id))
}

// parseCursor returns nil for the first page.
func parseCursor(text string) (*cursor, error) {
	if text == "" {
		return nil, nil
	}
	raw, err := base64.RawURLEncoding.DecodeString(text)
	if err != nil {
		return nil, ErrBadInput
	}
	micros, id, _ := strings.Cut(string(raw), ".")
	at, err := strconv.ParseInt(micros, 10, 64)
	// The database cannot hold every number as a time.
	if err != nil || at < 0 || at > 1<<53 || !spaces.IsID(id) {
		return nil, ErrBadInput
	}
	return &cursor{time.UnixMicro(at), id}, nil
}
