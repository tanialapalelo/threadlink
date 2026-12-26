// Package spaces holds the shared inbox of two people: making one, inviting
// the other person, and the check that keeps everyone else out.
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

	maxMembers    = 2
	maxNameLength = 60
	codeLength    = 6
	// Without 0, O, 1, I and L, which people confuse when typing a code.
	codeAlphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
)

// What can go wrong, apart from the database.
var (
	ErrNoUser         = errors.New("no such person")
	ErrNotFound       = errors.New("no such space")
	ErrClosed         = errors.New("space is closed")
	ErrFull           = errors.New("space is full")
	ErrAlreadyInSpace = errors.New("already in a space")
	ErrInvalidInvite  = errors.New("invite does not work")
	ErrBadName        = errors.New("name is not valid")
)

// Space is a space as one of its members sees it.
type Space struct {
	ID      string   `json:"id"`
	Name    *string  `json:"name"`
	Closed  bool     `json:"closed"`
	Members []Member `json:"members"`
	// Invite is set while the second place is free and a code is live.
	Invite *Invite `json:"invite"`
	// Left is set once the other person has left, which closes the space.
	Left *Left `json:"left"`
}

// Left is the person who is no longer in a closed space.
type Left struct {
	Name string    `json:"name"` // empty if they deleted their account
	At   time.Time `json:"at"`
}

// Member is one of the people in a space.
type Member struct {
	Name string `json:"name"`
	You  bool   `json:"you"`
	// Slot is 1 for the person who made the space. It decides their colour.
	Slot     int       `json:"slot"`
	JoinedAt time.Time `json:"joined_at"`
}

// Invite is the code that lets the second person join.
type Invite struct {
	Code      string    `json:"code"`
	ExpiresAt time.Time `json:"expires_at"`
}

// Person is the signed-in person.
type Person struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	SpaceID *string `json:"space_id"`
}

// Preview is what someone sees before joining.
type Preview struct {
	InviterName string  `json:"inviter_name"`
	SpaceName   *string `json:"space_name"`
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

// Me returns the signed-in person and the space they are in, if any.
func (s *Service) Me(ctx context.Context, userID string) (Person, error) {
	name, err := s.repo().userName(ctx, userID)
	if err != nil {
		return Person{}, err
	}
	p := Person{ID: userID, Name: name}
	spaceID, err := s.repo().currentSpace(ctx, userID)
	if err != nil {
		return Person{}, err
	}
	if spaceID != "" {
		p.SpaceID = &spaceID
	}
	return p, nil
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
		current, err := r.currentSpace(ctx, userID)
		if err != nil {
			return err
		}
		if current != "" {
			return ErrAlreadyInSpace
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

// Get returns the space. The caller has checked that userID is a member.
func (s *Service) Get(ctx context.Context, spaceID, userID string) (Space, error) {
	return s.repo().space(ctx, spaceID, userID)
}

// Rename changes the name; an empty one removes it.
func (s *Service) Rename(ctx context.Context, spaceID, userID, name string) (Space, error) {
	name, err := cleanName(name)
	if err != nil {
		return Space{}, err
	}
	renamed, err := s.repo().rename(ctx, spaceID, name)
	if err != nil {
		return Space{}, err
	}
	if !renamed {
		return Space{}, ErrClosed
	}
	return s.repo().space(ctx, spaceID, userID)
}

// NewInvite replaces the space's code.
func (s *Service) NewInvite(ctx context.Context, spaceID, userID string) (Space, error) {
	var space Space
	err := s.inTx(ctx, func(r repository) error {
		if err := r.lockSpaces(ctx, spaceID); err != nil {
			return err
		}
		closed, members, err := r.counts(ctx, spaceID)
		switch {
		case err != nil:
			return err
		case closed:
			return ErrClosed
		case members >= maxMembers:
			return ErrFull
		}
		if err := newInvite(ctx, r, spaceID); err != nil {
			return err
		}
		if err := r.touch(ctx, spaceID); err != nil {
			return err
		}
		space, err = r.space(ctx, spaceID, userID)
		return err
	})
	return space, err
}

// Look returns who a live code is from.
func (s *Service) Look(ctx context.Context, code string) (Preview, error) {
	code, err := normalizeCode(code)
	if err != nil {
		return Preview{}, err
	}
	inviter, spaceName, err := s.repo().preview(ctx, code)
	if err != nil {
		return Preview{}, err
	}
	first, _, _ := strings.Cut(strings.TrimSpace(inviter), " ")
	return Preview{InviterName: first, SpaceName: spaceName}, nil
}

// Accept puts the person in the space the code is for. A space they are alone
// in, and have never shared, is deleted to make room.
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
		own, err := r.currentSpace(ctx, userID)
		if err != nil {
			return err
		}
		locked := []string{found.spaceID}
		if own != "" && own != found.spaceID {
			locked = append(locked, own)
		}
		if err := r.lockSpaces(ctx, locked...); err != nil {
			return err
		}
		// Read again: it may have changed while waiting for the lock.
		if found, err = r.invite(ctx, code); err != nil {
			return err
		}
		if own != found.spaceID {
			if err := join(ctx, r, userID, own, code, found); err != nil {
				return err
			}
		}
		space, err = r.space(ctx, found.spaceID, userID)
		return err
	})
	return space, err
}

func join(ctx context.Context, r repository, userID, own, code string, found invite) error {
	closed, members, err := r.counts(ctx, found.spaceID)
	if errors.Is(err, ErrNotFound) || (err == nil && (!found.live || closed || members >= maxMembers)) {
		return ErrInvalidInvite
	}
	if err != nil {
		return err
	}
	if own != "" {
		ok, err := replaceable(ctx, r, own)
		if err != nil {
			return err
		}
		if !ok {
			return ErrAlreadyInSpace
		}
		if err := r.deleteSpace(ctx, own); err != nil {
			return err
		}
	}
	if err := r.addMember(ctx, found.spaceID, userID); err != nil {
		return err
	}
	if err := r.useInvite(ctx, code); err != nil {
		return err
	}
	return r.touch(ctx, found.spaceID)
}

// replaceable reports whether a space can be deleted without losing anything:
// open, without links, and nobody else was ever in it.
func replaceable(ctx context.Context, r repository, spaceID string) (bool, error) {
	closed, members, err := r.counts(ctx, spaceID)
	if err != nil {
		return false, err
	}
	if closed || members != 1 {
		return false, nil
	}
	linked, err := r.hasLinks(ctx, spaceID)
	return !linked, err
}

func newInvite(ctx context.Context, r repository, spaceID string) error {
	// A clash between two codes is very unlikely; three in a row is a fault.
	for range 3 {
		code, err := newCode()
		if err != nil {
			return err
		}
		stored, err := r.replaceInvite(ctx, spaceID, code, time.Now().Add(InviteTTL))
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
	if name != "" && !strings.ContainsFunc(name, IsVisible) {
		return "", ErrBadName
	}
	if utf8.RuneCountInString(name) > maxNameLength || strings.ContainsFunc(name, unicode.IsControl) {
		return "", ErrBadName
	}
	return name, nil
}

// Leave takes the person out of the space for good. That closes it for the one
// who stays, or deletes it when nobody does.
func (s *Service) Leave(ctx context.Context, spaceID, userID string) error {
	return s.inTx(ctx, func(r repository) error {
		if err := r.lockUser(ctx, userID); err != nil {
			return err
		}
		if err := r.lockSpaces(ctx, spaceID); err != nil {
			return err
		}
		return leave(ctx, r, spaceID, userID)
	})
}

// leave needs the space to be locked.
func leave(ctx context.Context, r repository, spaceID, userID string) error {
	left, err := r.leave(ctx, spaceID, userID)
	if err != nil {
		return err
	}
	if !left {
		return ErrNotFound // asked twice at once
	}
	empty, err := r.isEmpty(ctx, spaceID)
	if err != nil {
		return err
	}
	if empty {
		return r.deleteSpace(ctx, spaceID)
	}
	return r.close(ctx, spaceID)
}

// DeleteAccount leaves the person's space and deletes everything that is
// theirs: sessions, devices, notes, the saved list, and the links they sent
// with what the other person wrote on them.
func (s *Service) DeleteAccount(ctx context.Context, userID string) error {
	return s.inTx(ctx, func(r repository) error {
		if err := r.lockUser(ctx, userID); err != nil {
			return err
		}
		current, err := r.currentSpace(ctx, userID)
		if err != nil {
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
		if current != "" {
			if err := leave(ctx, r, current, userID); err != nil {
				return err
			}
		}
		if err := r.deleteUser(ctx, userID); err != nil {
			return err
		}
		return r.touchAll(ctx, all)
	})
}

// membership is ErrNotFound unless userID is in the space now.
func (s *Service) membership(ctx context.Context, spaceID, userID string) (closed bool, err error) {
	return s.repo().membership(ctx, spaceID, userID)
}
