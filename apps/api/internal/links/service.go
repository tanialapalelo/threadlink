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
	"threadlink/api/internal/notifications"
	"threadlink/api/internal/previews"
	"threadlink/api/internal/spaces"
)

const (
	// PreviewJob fills in the preview of a link that was sent without one.
	PreviewJob = "preview"

	pageSize       = 30
	maxNoteLength  = 1000
	maxTagLength   = 30
	maxTagsPerLink = 20
	maxSearchWords = 10
	maxSearchRunes = 200
	maxTags        = 500 // in one space
)

// What can go wrong, apart from the database and the errors of spaces.
var (
	ErrNotFound = errors.New("no such link")
	ErrBadURL   = previews.ErrBadURL
	ErrBadNote  = errors.New("note is too long")
	ErrBadInput = errors.New("not valid")
	ErrTakenID  = errors.New("another link has this ID")
	ErrBadTag   = errors.New("tag name is not valid")
	ErrTagTaken = errors.New("there is a tag with this name")
	ErrManyTags = errors.New("too many tags on one link")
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
	Tags           []Tag     `json:"tags"`
	Saved          bool      `json:"saved"`          // by the person asking
	SavedByOther   bool      `json:"saved_by_other"` // by the other one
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
	// Total counts the matches on every page, and TotalAnywhere the ones that
	// match the words with no other filter. Only for a search.
	Total         *int `json:"total,omitempty"`
	TotalAnywhere *int `json:"total_anywhere,omitempty"`
}

// Who sent a link, for Filter.
const (
	FromMe    = "me"
	FromOther = "other"
)

// Filter says which links to list. Empty fields do not filter.
type Filter struct {
	Unseen bool
	From   string // FromMe or FromOther
	Type   string
	TagID  string
	// Search is words that must all be in the title, the domain or a note.
	Search string
	// Count asks for the totals.
	Count  bool
	Cursor string
}

func (f Filter) check() error {
	switch f.From {
	case "", FromMe, FromOther:
	default:
		return ErrBadInput
	}
	switch f.Type {
	case "", previews.TypeVideo, previews.TypeReel, previews.TypePodcast, previews.TypeArticle, previews.TypeImage, previews.TypeLink:
	default:
		return ErrBadInput
	}
	if f.TagID != "" && !spaces.IsID(f.TagID) {
		return ErrBadInput
	}
	if strings.ContainsRune(f.Search, 0) || !utf8.ValidString(f.Search) || len(strings.Fields(f.Search)) > maxSearchWords ||
		utf8.RuneCountInString(f.Search) > maxSearchRunes {
		return ErrBadInput
	}
	return nil
}

// NewLink is a link to send.
type NewLink struct {
	ID   string
	URL  string
	Note string
	Tags []string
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
	if err := f.check(); err != nil {
		return Page{}, err
	}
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
	if page.Unseen, err = s.repo().count(ctx, spaceID, userID, Filter{Unseen: true}); err != nil {
		return Page{}, err
	}
	if f.Count {
		total, anywhere := len(page.Links), 0
		if f.Cursor != "" || page.Next != nil { // otherwise this page is all of it
			if total, err = s.repo().count(ctx, spaceID, userID, f); err != nil {
				return Page{}, err
			}
		}
		if anywhere = total; f.Unseen || f.From != "" || f.Type != "" || f.TagID != "" {
			if anywhere, err = s.repo().count(ctx, spaceID, userID, Filter{Search: f.Search}); err != nil {
				return Page{}, err
			}
		}
		page.Total, page.TotalAnywhere = &total, &anywhere
	}
	return page, nil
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
	tags, err := cleanTags(n.Tags)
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
			if _, err := r.putNote(ctx, n.ID, userID, note); err != nil {
				return err
			}
		}
		for _, name := range tags {
			if err := r.addTag(ctx, spaceID, n.ID, name); err != nil {
				return err
			}
		}
		if err := r.checkTags(ctx, spaceID, n.ID); err != nil {
			return err
		}
		// The notification has the title in it, so it waits for the preview.
		if complete {
			err = tell(ctx, r, notifications.NewLink, spaceID, n.ID, userID)
		} else {
			err = jobs.Add(ctx, r.db, PreviewJob, previewJob{spaceID, n.ID, userID})
		}
		if err != nil {
			return err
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
	return s.change(ctx, spaceID, userID, linkID, touch, func(r repository) error {
		if text == "" {
			return r.deleteNote(ctx, linkID, userID)
		}
		first, err := r.putNote(ctx, linkID, userID, text)
		if err != nil || !first {
			return err // correcting a note is no news
		}
		return tell(ctx, r, notifications.NewNote, spaceID, linkID, userID)
	})
}

// change runs fn on a link of this space, and returns the link after it.
func (s *Service) change(ctx context.Context, spaceID, userID, linkID string, touch touchFunc, fn func(repository) error) (Link, error) {
	var link Link
	err := s.inTx(ctx, func(r repository) error {
		if err := touch(ctx, r.db, spaceID); err != nil {
			return err
		}
		if _, err := r.get(ctx, spaceID, userID, linkID); err != nil {
			return err
		}
		if err := fn(r); err != nil {
			return err
		}
		var err error
		link, err = r.get(ctx, spaceID, userID, linkID)
		return err
	})
	return link, err
}

type previewJob struct {
	SpaceID string `json:"space_id"`
	LinkID  string `json:"link_id"`
	// SenderID is who sent it: the other person hears about it afterwards.
	SenderID string `json:"sender_id"`
}

func tell(ctx context.Context, r repository, about notifications.About, spaceID, linkID, actorID string) error {
	return notifications.Tell(ctx, r.db, notifications.Event{About: about, SpaceID: spaceID, LinkID: linkID, ActorID: actorID})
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
	err = s.storePreview(ctx, job, address, preview)
	if err != nil && last {
		// Whatever the page put in there, the other person still gets the link.
		return s.storePreview(ctx, job, address, previews.Preview{Type: previews.TypeLink})
	}
	return err
}

func (s *Service) storePreview(ctx context.Context, job previewJob, address string, preview previews.Preview) error {
	return s.inTx(ctx, func(r repository) error {
		if err := spaces.TouchClosed(ctx, r.db, job.SpaceID); errors.Is(err, spaces.ErrNotFound) {
			return nil
		} else if err != nil {
			return err
		}
		stored, err := r.setPreview(ctx, job.SpaceID, job.LinkID, address, preview)
		if err != nil || !stored {
			return err
		}
		return tell(ctx, r, notifications.NewLink, job.SpaceID, job.LinkID, job.SenderID)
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
