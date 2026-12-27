// Package spaces holds the shared inboxes of a couple, a family, friends or a
// team: making one, inviting people, and the check that keeps everyone else
// out.
package spaces

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	// InviteTTL is how long an invite code works.
	InviteTTL = 7 * 24 * time.Hour

	maxMembers    = 20 // the database holds it too
	maxSpaces     = 20 // that one person is in
	maxNameLength = 60
	codeLength    = 8 // one code lets many people in, so it must be hard to guess
	// Without 0, O, 1, I and L, which people confuse when typing a code.
	codeAlphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
)

// What can go wrong, apart from the database.
var (
	ErrNoUser        = errors.New("no such person")
	ErrNotFound      = errors.New("no such space")
	ErrFull          = errors.New("space is full")
	ErrManySpaces    = errors.New("in too many spaces")
	ErrNotOwner      = errors.New("only the owner can do this")
	ErrInvalidInvite = errors.New("invite does not work")
	ErrBadName       = errors.New("name is not valid")
)

// Space is a space as one of its members sees it.
type Space struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	// Members starts with the owner.
	Members []Member `json:"members"`
	// Invite is set while a code is live.
	Invite *Invite `json:"invite"`
}

// Member is one of the people in a space.
type Member struct {
	ID       string    `json:"id"`
	Name     string    `json:"name"`
	You      bool      `json:"you"`
	Owner    bool      `json:"owner"`
	JoinedAt time.Time `json:"joined_at"`
}

// Invite is the code that lets people join until it expires.
type Invite struct {
	Code      string    `json:"code"`
	ExpiresAt time.Time `json:"expires_at"`
}

// Person is the signed-in person, with the spaces they are in.
type Person struct {
	ID     string    `json:"id"`
	Name   string    `json:"name"`
	Spaces []Summary `json:"spaces"`
}

// Summary is a space in a list.
type Summary struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Members int    `json:"members"`
	Unseen  int    `json:"unseen"` // links this person has not opened yet
}

// Preview is what someone sees before joining.
type Preview struct {
	InviterName string `json:"inviter_name"` // the owner's first name
	SpaceName   string `json:"space_name"`
	Members     int    `json:"members"`
}

// Service holds the rules for spaces and invites.
type Service struct {
	db *sql.DB
}

// NewService works on db.
func NewService(db *sql.DB) *Service {
	return &Service{db: db}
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

// Me returns the signed-in person and the spaces they are in.
func (s *Service) Me(ctx context.Context, userID string) (Person, error) {
	name, err := s.repo().userName(ctx, userID)
	if err != nil {
		return Person{}, err
	}
	mine, err := s.repo().mySpaces(ctx, userID)
	if err != nil {
		return Person{}, err
	}
	return Person{ID: userID, Name: name, Spaces: mine}, nil
}

// Create makes a space with this person in it and a first invite code.
func (s *Service) Create(ctx context.Context, userID, name string) (Space, error) {
	name, err := cleanName(name)
	if err != nil {
		return Space{}, err
	}
	var space Space
	err = s.inTx(ctx, func(r repository) error {
		if err := r.lockUser(ctx, userID); err != nil {
			return err
		}
		if err := roomForAnother(ctx, r, userID); err != nil {
			return err
		}
		id, err := r.createSpace(ctx, name, userID)
		if err != nil {
			return err
		}
		if err := r.addMember(ctx, id, userID); err != nil {
			return err
		}
		if err := newInvite(ctx, r, id); err != nil {
			return err
		}
		space, err = r.space(ctx, id, userID)
		return err
	})
	return space, err
}

func roomForAnother(ctx context.Context, r repository, userID string) error {
	n, err := r.countSpaces(ctx, userID)
	if err == nil && n >= maxSpaces {
		return ErrManySpaces
	}
	return err
}

// Get returns the space. The caller has checked that userID is a member.
func (s *Service) Get(ctx context.Context, spaceID, userID string) (Space, error) {
	return s.repo().space(ctx, spaceID, userID)
}

// Rename changes the name. Any member can.
func (s *Service) Rename(ctx context.Context, spaceID, userID, name string) (Space, error) {
	name, err := cleanName(name)
	if err != nil {
		return Space{}, err
	}
	var space Space
	err = s.inTx(ctx, func(r repository) error {
		if err := TouchAs(ctx, r.db, spaceID, userID); err != nil {
			return err
		}
		if err := r.rename(ctx, spaceID, name); err != nil {
			return err
		}
		space, err = r.space(ctx, spaceID, userID)
		return err
	})
	return space, err
}

// NewInvite replaces the space's code.
func (s *Service) NewInvite(ctx context.Context, spaceID, userID string) (Space, error) {
	return s.asOwner(ctx, spaceID, userID, func(r repository) error {
		members, err := r.countMembers(ctx, spaceID)
		if err != nil {
			return err
		}
		if members >= maxMembers {
			return ErrFull
		}
		return newInvite(ctx, r, spaceID)
	})
}

// EndInvite turns the code off, so nobody new can join.
func (s *Service) EndInvite(ctx context.Context, spaceID, userID string) (Space, error) {
	return s.asOwner(ctx, spaceID, userID, func(r repository) error { return r.dropInvite(ctx, spaceID) })
}

// Remove takes another person out of the space. What they sent stays. The code
// ends too: they may still have it.
func (s *Service) Remove(ctx context.Context, spaceID, userID, memberID string) (Space, error) {
	if memberID == userID {
		return Space{}, ErrBadName // that is leaving
	}
	return s.asOwner(ctx, spaceID, userID, func(r repository) error {
		removed, err := r.leave(ctx, spaceID, memberID)
		if err != nil {
			return err
		}
		if !removed {
			return ErrNotFound
		}
		return r.dropInvite(ctx, spaceID)
	})
}

// asOwner runs fn if the person owns the space, and returns the space after it.
func (s *Service) asOwner(ctx context.Context, spaceID, userID string, fn func(repository) error) (Space, error) {
	var space Space
	err := s.inTx(ctx, func(r repository) error {
		if err := TouchAs(ctx, r.db, spaceID, userID); err != nil {
			return err
		}
		is, err := IsOwner(ctx, r.db, spaceID, userID)
		if err != nil {
			return err
		}
		if !is {
			return ErrNotOwner
		}
		if err := fn(r); err != nil {
			return err
		}
		space, err = r.space(ctx, spaceID, userID)
		return err
	})
	return space, err
}

// Look returns what a live code opens.
func (s *Service) Look(ctx context.Context, code string) (Preview, error) {
	code, err := normalizeCode(code)
	if err != nil {
		return Preview{}, err
	}
	preview, err := s.repo().preview(ctx, code)
	if err != nil {
		return Preview{}, err
	}
	preview.InviterName, _, _ = strings.Cut(strings.TrimSpace(preview.InviterName), " ")
	return preview, nil
}

// Accept puts the person in the space the code is for. For somebody who is in
// it already, nothing changes.
func (s *Service) Accept(ctx context.Context, userID, code string) (Space, error) {
	code, err := normalizeCode(code)
	if err != nil {
		return Space{}, err
	}
	var space Space
	err = s.inTx(ctx, func(r repository) error {
		if err := r.lockUser(ctx, userID); err != nil {
			return err
		}
		found, err := r.invite(ctx, code)
		if err != nil {
			return err
		}
		if err := r.lockSpaces(ctx, found.spaceID); err != nil {
			return err
		}
		// Read again: it may have changed while waiting for the lock.
		if found, err = r.invite(ctx, code); err != nil {
			return err
		}
		in, err := r.isMember(ctx, found.spaceID, userID)
		if err != nil {
			return err
		}
		if !in {
			if err := join(ctx, r, userID, found); err != nil {
				return err
			}
		}
		space, err = r.space(ctx, found.spaceID, userID)
		return err
	})
	return space, err
}

// join needs the person and the space to be locked.
func join(ctx context.Context, r repository, userID string, found invite) error {
	members, err := r.countMembers(ctx, found.spaceID)
	if errors.Is(err, ErrNotFound) || (err == nil && (!found.live || members >= maxMembers)) {
		return ErrInvalidInvite
	}
	if err != nil {
		return err
	}
	if err := roomForAnother(ctx, r, userID); err != nil {
		return err
	}
	if err := r.addMember(ctx, found.spaceID, userID); err != nil {
		return err
	}
	return Touch(ctx, r.db, found.spaceID)
}

func newInvite(ctx context.Context, r repository, spaceID string) error {
	if err := r.dropInvite(ctx, spaceID); err != nil {
		return err
	}
	// A clash between two codes is very unlikely; three in a row is a fault.
	for range 3 {
		code, err := newCode()
		if err != nil {
			return err
		}
		stored, err := r.addInvite(ctx, spaceID, code, time.Now().Add(InviteTTL))
		if err != nil || stored {
			return err
		}
	}
	return errors.New("no free invite code")
}

func newCode() (string, error) {
	code := make([]byte, codeLength)
	for i := range code {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(codeAlphabet))))
		if err != nil {
			return "", fmt.Errorf("make invite code: %w", err)
		}
		code[i] = codeAlphabet[n.Int64()]
	}
	return string(code), nil
}

// normalizeCode accepts a code as people type it. Anything that could not be
// a code is turned away before it reaches the database.
func normalizeCode(code string) (string, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if len(code) != codeLength || strings.Trim(code, codeAlphabet) != "" {
		return "", ErrInvalidInvite
	}
	return code, nil
}

// WithoutBidi drops the invisible marks that turn the text around them.
func WithoutBidi(text string) string {
	return strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Bidi_Control, r) {
			return -1
		}
		return r
	}, text)
}

// IsVisible reports whether a character can be seen. A name needs one.
func IsVisible(r rune) bool { return unicode.IsGraphic(r) && !unicode.IsSpace(r) && !unicode.IsMark(r) }

func cleanName(name string) (string, error) {
	name = strings.TrimSpace(WithoutBidi(name))
	if !strings.ContainsFunc(name, IsVisible) {
		return "", ErrBadName
	}
	if utf8.RuneCountInString(name) > maxNameLength || strings.ContainsFunc(name, unicode.IsControl) {
		return "", ErrBadName
	}
	return name, nil
}

// Leave takes the person out of the space. What they sent stays. The space is
// deleted when nobody is left.
func (s *Service) Leave(ctx context.Context, spaceID, userID string) error {
	return s.inTx(ctx, func(r repository) error {
		if err := r.lockUser(ctx, userID); err != nil {
			return err
		}
		if err := r.lockSpaces(ctx, spaceID); err != nil {
			return err
		}
		left, err := r.leave(ctx, spaceID, userID)
		if err != nil {
			return err
		}
		if !left {
			return ErrNotFound // asked twice at once
		}
		return tidy(ctx, r, spaceID)
	})
}

// tidy comes after somebody left a space, which must be locked.
func tidy(ctx context.Context, r repository, spaceID string) error {
	members, err := r.countMembers(ctx, spaceID)
	if errors.Is(err, ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if members == 0 {
		return r.deleteSpace(ctx, spaceID)
	}
	return Touch(ctx, r.db, spaceID)
}

// DeleteAccount deletes everything that is the person's: sessions, devices,
// notes, the saved list, and the links they sent with what others wrote on
// them. Their place in every space goes with it.
func (s *Service) DeleteAccount(ctx context.Context, userID string) error {
	return s.inTx(ctx, func(r repository) error {
		if err := r.lockUser(ctx, userID); err != nil {
			return err
		}
		// Also the spaces they left: their links are still in there.
		all, err := r.everySpace(ctx, userID)
		if err != nil {
			return err
		}
		if err := r.lockSpaces(ctx, all...); err != nil {
			return err
		}
		if err := r.deleteUser(ctx, userID); err != nil {
			return err
		}
		for _, id := range all {
			if err := tidy(ctx, r, id); err != nil {
				return err
			}
		}
		return nil
	})
}

func (s *Service) isMember(ctx context.Context, spaceID, userID string) (bool, error) {
	return s.repo().isMember(ctx, spaceID, userID)
}
