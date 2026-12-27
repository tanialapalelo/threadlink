// Package links holds what people in a space send each other: the links, what
// they wrote about them, and who has seen which.
package links

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"slices"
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
	maxNotes       = 200 // on one link
	recentNotes    = 20
)

// What can go wrong, apart from the database and the errors of spaces.
var (
	ErrNotFound  = errors.New("no such link")
	ErrBadURL    = previews.ErrBadURL
	ErrBadNote   = errors.New("note is too long")
	ErrBadInput  = errors.New("not valid")
	ErrTakenID   = errors.New("another link has this ID")
	ErrBadTag    = errors.New("tag name is not valid")
	ErrTagTaken  = errors.New("there is a tag with this name")
	ErrManyTags  = errors.New("too many tags on one link")
	ErrManyNotes = errors.New("too many notes on one link")
)

// Author is who sent a link or wrote a note. They may have left the space.
type Author struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// Link is a link as one of the people in the space sees it.
type Link struct {
	ID             string    `json:"id"`
	SpaceID        string    `json:"space_id"`
	URL            string    `json:"url"`
	Title          string    `json:"title"`
	ThumbnailURL   string    `json:"thumbnail_url"`
	Domain         string    `json:"domain"`
	Type           string    `json:"type"`
	PreviewPending bool      `json:"preview_pending"`
	Sender         Author    `json:"sender"`
	Mine           bool      `json:"mine"`   // sent by the person asking
	Unseen         bool      `json:"unseen"` // sent to them, and not opened yet
	CreatedAt      time.Time `json:"created_at"`
	// Notes is one note in a list, and all of them for a single link, the
	// oldest first.
	Notes     []Note `json:"notes"`
	NoteCount int    `json:"note_count"`
	Tags      []Tag  `json:"tags"`
	Saved     bool   `json:"saved"` // by the person asking
	// SeenBy is only there for a single link, without its sender.
	SeenBy []Author `json:"seen_by,omitempty"`
}

// Note is what somebody wrote about a link.
type Note struct {
	ID        string    `json:"id"`
	Author    Author    `json:"author"`
	Mine      bool      `json:"mine"`
	Text      string    `json:"text"`
	CreatedAt time.Time `json:"created_at"`
}

// RecentNote is a note with the link it is on.
type RecentNote struct {
	Note
	Link struct {
		ID           string `json:"id"`
		Title        string `json:"title"`
		Domain       string `json:"domain"`
		Type         string `json:"type"`
		ThumbnailURL string `json:"thumbnail_url"`
	} `json:"link"`
}

// Page is part of a list, newest first.
type Page struct {
	Links []Link `json:"links"`
	// Next asks for the page after this one. Nil on the last page.
	Next   *string `json:"next"`
	Unseen int     `json:"unseen"` // without the filters
	// Total counts the matches on every page, and TotalAnywhere the ones that
	// match the words with no other filter. Only for a search.
	Total         *int `json:"total,omitempty"`
	TotalAnywhere *int `json:"total_anywhere,omitempty"`
}

// Filter says which links to list. Empty fields do not filter.
type Filter struct {
	Unseen bool
	From   string // the ID of who sent it
	Type   string
	TagID  string
	// Search is words that must all be in the title, the domain or a note.
	Search string
	// Count asks for the totals.
	Count  bool
	Cursor string
}

func (f Filter) check() error {
	switch f.Type {
	case "", previews.TypeVideo, previews.TypeReel, previews.TypePodcast, previews.TypeArticle, previews.TypeImage, previews.TypeLink:
	default:
		return ErrBadInput
	}
	if (f.TagID != "" && !spaces.IsID(f.TagID)) || (f.From != "" && !spaces.IsID(f.From)) {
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

// List returns one page of the links in a space, or in all of the person's
// spaces if spaceID is empty.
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
		if err := spaces.TouchAs(ctx, r.db, spaceID, userID); err != nil {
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
			if _, err := r.addNote(ctx, n.ID, userID, "", note); err != nil {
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
			err = notifications.Tell(ctx, r.db, notifications.Event{About: notifications.NewLink, SpaceID: spaceID, LinkID: n.ID, ActorID: userID})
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

// Delete removes a link with everything on it. Who sent it can, and the owner
// of the space.
func (s *Service) Delete(ctx context.Context, spaceID, userID, linkID string) error {
	return s.inTx(ctx, func(r repository) error {
		if err := spaces.TouchAs(ctx, r.db, spaceID, userID); err != nil {
			return err
		}
		owner, err := spaces.IsOwner(ctx, r.db, spaceID, userID)
		if err != nil {
			return err
		}
		return r.delete(ctx, spaceID, userID, linkID, owner)
	})
}

// See records that this person opened a link. For their own it does nothing.
func (s *Service) See(ctx context.Context, spaceID, userID, linkID string) error {
	// Without this, opening a link again would tell everyone's app that
	// something changed.
	link, err := s.repo().get(ctx, spaceID, userID, linkID)
	if err != nil || link.Mine || slices.ContainsFunc(link.SeenBy, func(a Author) bool { return a.ID == userID }) {
		return err
	}
	return s.inTx(ctx, func(r repository) error {
		if err := spaces.TouchAs(ctx, r.db, spaceID, userID); err != nil {
			return err
		}
		return r.see(ctx, userID, linkID)
	})
}

// RecentNotes returns the last notes in the space, the newest first.
func (s *Service) RecentNotes(ctx context.Context, spaceID, userID string) ([]RecentNote, error) {
	return s.repo().recentNotes(ctx, spaceID, userID, recentNotes)
}

// AddNote writes a note on a link. Sending the same ID again changes nothing.
func (s *Service) AddNote(ctx context.Context, spaceID, userID, linkID, noteID, text string) (Link, error) {
	text, err := cleanNote(text)
	if err != nil {
		return Link{}, err
	}
	if text == "" || !spaces.IsID(noteID) {
		return Link{}, ErrBadInput
	}
	return s.change(ctx, spaceID, userID, linkID, func(r repository, link Link) error {
		added, err := r.addNote(ctx, linkID, userID, noteID, text)
		if err != nil {
			return err
		}
		if !added {
			if slices.ContainsFunc(link.Notes, func(n Note) bool { return n.Mine && strings.EqualFold(n.ID, noteID) }) {
				return nil
			}
			return ErrTakenID
		}
		// After adding: only one note at a time is written in a space.
		if n, err := r.countNotes(ctx, linkID); err != nil || n > maxNotes {
			return errors.Join(err, ErrManyNotes)
		}
		return notifications.Tell(ctx, r.db, notifications.Event{
			About: notifications.NewNote, SpaceID: spaceID, LinkID: linkID, NoteID: noteID, ActorID: userID,
		})
	})
}

// EditNote changes a note of this person. Nobody is told.
func (s *Service) EditNote(ctx context.Context, spaceID, userID, linkID, noteID, text string) (Link, error) {
	text, err := cleanNote(text)
	if err != nil {
		return Link{}, err
	}
	if text == "" {
		return Link{}, ErrBadInput
	}
	return s.change(ctx, spaceID, userID, linkID, func(r repository, _ Link) error {
		return r.editNote(ctx, linkID, userID, noteID, text)
	})
}

// DeleteNote removes a note. Who wrote it can, and the owner of the space.
func (s *Service) DeleteNote(ctx context.Context, spaceID, userID, linkID, noteID string) (Link, error) {
	return s.change(ctx, spaceID, userID, linkID, func(r repository, _ Link) error {
		owner, err := spaces.IsOwner(ctx, r.db, spaceID, userID)
		if err != nil {
			return err
		}
		return r.deleteNote(ctx, linkID, userID, noteID, owner)
	})
}

// change runs fn on a link of this space, and returns the link after it.
func (s *Service) change(ctx context.Context, spaceID, userID, linkID string, fn func(repository, Link) error) (Link, error) {
	var link Link
	err := s.inTx(ctx, func(r repository) error {
		if err := spaces.TouchAs(ctx, r.db, spaceID, userID); err != nil {
			return err
		}
		before, err := r.get(ctx, spaceID, userID, linkID)
		if err != nil {
			return err
		}
		if err := fn(r, before); err != nil {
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
	// SenderID is who sent it: the others hear about it afterwards.
	SenderID string `json:"sender_id"`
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
		// Whatever the page put in there, the others still get the link.
		return s.storePreview(ctx, job, address, previews.Preview{Type: previews.TypeLink})
	}
	return err
}

func (s *Service) storePreview(ctx context.Context, job previewJob, address string, preview previews.Preview) error {
	return s.inTx(ctx, func(r repository) error {
		if err := spaces.Touch(ctx, r.db, job.SpaceID); errors.Is(err, spaces.ErrNotFound) {
			return nil
		} else if err != nil {
			return err
		}
		stored, err := r.setPreview(ctx, job.SpaceID, job.LinkID, address, preview)
		if err != nil || !stored {
			return err
		}
		return notifications.Tell(ctx, r.db, notifications.Event{
			About: notifications.NewLink, SpaceID: job.SpaceID, LinkID: job.LinkID, ActorID: job.SenderID,
		})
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
