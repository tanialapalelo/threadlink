package spaces

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"threadlink/api/internal/db"
)

// repository holds the SQL for spaces, their members and invites.
type repository struct {
	db db.Querier
}

// userName returns a person's name, or ErrNoUser.
func (r repository) userName(ctx context.Context, userID string) (string, error) {
	var name string
	err := r.db.QueryRowContext(ctx, `SELECT name FROM users WHERE id = $1`, userID).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNoUser
	}
	if err != nil {
		return "", fmt.Errorf("read person: %w", err)
	}
	return name, nil
}

// lockUser makes other changes to this person's membership wait, so the
// limit on spaces holds. It does not block rows that only refer to the person.
func (r repository) lockUser(ctx context.Context, userID string) error {
	var id string
	err := r.db.QueryRowContext(ctx, `SELECT id FROM users WHERE id = $1 FOR NO KEY UPDATE`, userID).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNoUser
	}
	if err != nil {
		return fmt.Errorf("lock person: %w", err)
	}
	return nil
}

// mySpaces returns the spaces the person is in, the first one joined first.
func (r repository) mySpaces(ctx context.Context, userID string) ([]Summary, error) {
	spaces := []Summary{}
	rows, err := r.db.QueryContext(ctx,
		`SELECT s.id, COALESCE(s.name, ''),
		        (SELECT count(*) FROM space_members WHERE space_id = s.id AND left_at IS NULL),
		        (SELECT count(*) FROM links l WHERE l.space_id = s.id AND l.sender_id <> $1 AND l.created_at > m.joined_at
		           AND NOT EXISTS (SELECT 1 FROM link_views v WHERE v.link_id = l.id AND v.user_id = $1))
		 FROM space_members m JOIN spaces s ON s.id = m.space_id
		 WHERE m.user_id = $1 AND m.left_at IS NULL ORDER BY m.joined_at, s.id`, userID)
	if err != nil {
		return nil, fmt.Errorf("read spaces: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var s Summary
		if err := rows.Scan(&s.ID, &s.Name, &s.Members, &s.Unseen); err != nil {
			return nil, fmt.Errorf("read spaces: %w", err)
		}
		spaces = append(spaces, s)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read spaces: %w", err)
	}
	return spaces, nil
}

func (r repository) countSpaces(ctx context.Context, userID string) (int, error) {
	var n int
	err := r.db.QueryRowContext(ctx,
		`SELECT count(*) FROM space_members WHERE user_id = $1 AND left_at IS NULL`, userID).Scan(&n)
	if err != nil {
		return 0, fmt.Errorf("count spaces: %w", err)
	}
	return n, nil
}

// isMember reports whether the person is in the space now.
func (r repository) isMember(ctx context.Context, spaceID, userID string) (bool, error) {
	var is bool
	err := r.db.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM space_members WHERE space_id = $1 AND user_id = $2 AND left_at IS NULL)`,
		spaceID, userID).Scan(&is)
	if err != nil {
		return false, fmt.Errorf("check membership: %w", err)
	}
	return is, nil
}

// owner is who has been in space s the longest without a break. So a space
// always has one, also after the person who made it leaves.
const owner = `(SELECT user_id FROM space_members WHERE space_id = s.id AND left_at IS NULL ORDER BY joined_at, slot LIMIT 1)`

// IsOwner reports whether the person owns the space now.
func IsOwner(ctx context.Context, q db.Querier, spaceID, userID string) (bool, error) {
	var is bool
	err := q.QueryRowContext(ctx, `SELECT COALESCE(`+owner+` = $2, false) FROM spaces s WHERE s.id = $1`, spaceID, userID).Scan(&is)
	if errors.Is(err, sql.ErrNoRows) {
		return false, ErrNotFound
	}
	if err != nil {
		return false, fmt.Errorf("check owner: %w", err)
	}
	return is, nil
}

// lockSpaces locks the spaces that exist, always in the same order so that two
// requests cannot wait for each other.
func (r repository) lockSpaces(ctx context.Context, ids ...string) error {
	rows, err := r.db.QueryContext(ctx,
		`SELECT id FROM spaces WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`, ids)
	if err != nil {
		return fmt.Errorf("lock spaces: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("lock spaces: %w", err)
	}
	return nil
}

// countMembers returns how many people are in the space now. A space that does
// not exist is ErrNotFound.
func (r repository) countMembers(ctx context.Context, spaceID string) (int, error) {
	var n int
	err := r.db.QueryRowContext(ctx,
		`SELECT (SELECT count(*) FROM space_members WHERE space_id = s.id AND left_at IS NULL)
		 FROM spaces s WHERE id = $1`, spaceID).Scan(&n)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("count members: %w", err)
	}
	return n, nil
}

func (r repository) createSpace(ctx context.Context, name, userID string) (string, error) {
	var id string
	err := r.db.QueryRowContext(ctx,
		`INSERT INTO spaces (name, created_by) VALUES ($1, $2) RETURNING id`,
		name, userID).Scan(&id)
	if err != nil {
		return "", fmt.Errorf("create space: %w", err)
	}
	return id, nil
}

// addMember puts the person in the first free slot, also when they were in the
// space before. The caller has checked that one is free.
func (r repository) addMember(ctx context.Context, spaceID, userID string) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO space_members (space_id, user_id, slot)
		 SELECT $1, $2, min(n) FROM generate_series(1, $3) n
		 WHERE NOT EXISTS (SELECT 1 FROM space_members WHERE space_id = $1 AND slot = n AND left_at IS NULL)
		 ON CONFLICT (space_id, user_id) DO UPDATE SET slot = EXCLUDED.slot, joined_at = now(), left_at = NULL`,
		spaceID, userID, maxMembers)
	if err != nil {
		return fmt.Errorf("add member: %w", err)
	}
	return nil
}

func (r repository) deleteSpace(ctx context.Context, spaceID string) error {
	if _, err := r.db.ExecContext(ctx, `DELETE FROM spaces WHERE id = $1`, spaceID); err != nil {
		return fmt.Errorf("delete space: %w", err)
	}
	return nil
}

func (r repository) rename(ctx context.Context, spaceID, name string) error {
	if _, err := r.db.ExecContext(ctx, `UPDATE spaces SET name = $2 WHERE id = $1`, spaceID, name); err != nil {
		return fmt.Errorf("rename space: %w", err)
	}
	return nil
}

// Touch records that something in the space changes, and refuses if the space
// is gone. It also makes writes to one space take turns, so it or TouchAs comes
// first in the transaction of every write.
func Touch(ctx context.Context, q db.Querier, spaceID string) error {
	res, err := q.ExecContext(ctx, `UPDATE spaces SET changed_at = clock_timestamp() WHERE id = $1`, spaceID)
	if err != nil {
		return fmt.Errorf("mark space changed: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("mark space changed: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// TouchAs is Touch for a write by userID. It also refuses if they are not a
// member anymore: they may have been removed while waiting for their turn. That
// is a statement of its own, since one that waited still reads the old state.
func TouchAs(ctx context.Context, q db.Querier, spaceID, userID string) error {
	if err := Touch(ctx, q, spaceID); err != nil {
		return err
	}
	if in, err := (repository{db: q}).isMember(ctx, spaceID, userID); err != nil || !in {
		return errors.Join(err, ErrNotFound)
	}
	return nil
}

// space reads a space as userID sees it.
func (r repository) space(ctx context.Context, spaceID, userID string) (Space, error) {
	s := Space{ID: spaceID, Members: []Member{}}
	err := r.db.QueryRowContext(ctx, `SELECT COALESCE(name, '') FROM spaces WHERE id = $1`, spaceID).Scan(&s.Name)
	if errors.Is(err, sql.ErrNoRows) {
		return Space{}, ErrNotFound
	}
	if err != nil {
		return Space{}, fmt.Errorf("read space: %w", err)
	}

	// In the order that decides who the owner is.
	rows, err := r.db.QueryContext(ctx,
		`SELECT u.id, u.name, u.id = $2, m.joined_at FROM space_members m JOIN users u ON u.id = m.user_id
		 WHERE m.space_id = $1 AND m.left_at IS NULL ORDER BY m.joined_at, m.slot`, spaceID, userID)
	if err != nil {
		return Space{}, fmt.Errorf("read members: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		m := Member{Owner: len(s.Members) == 0}
		if err := rows.Scan(&m.ID, &m.Name, &m.You, &m.JoinedAt); err != nil {
			return Space{}, fmt.Errorf("read member: %w", err)
		}
		s.Members = append(s.Members, m)
	}
	if err := rows.Err(); err != nil {
		return Space{}, fmt.Errorf("read members: %w", err)
	}

	var invite Invite
	err = r.db.QueryRowContext(ctx,
		`SELECT code, expires_at FROM invites WHERE space_id = $1 AND expires_at > now()
		 ORDER BY created_at DESC LIMIT 1`, spaceID).Scan(&invite.Code, &invite.ExpiresAt)
	switch {
	case errors.Is(err, sql.ErrNoRows):
	case err != nil:
		return Space{}, fmt.Errorf("read invite: %w", err)
	default:
		s.Invite = &invite
	}
	return s, nil
}

// dropInvite ends the space's code.
func (r repository) dropInvite(ctx context.Context, spaceID string) error {
	if _, err := r.db.ExecContext(ctx, `DELETE FROM invites WHERE space_id = $1`, spaceID); err != nil {
		return fmt.Errorf("drop invite: %w", err)
	}
	return nil
}

// addInvite reports false if the code is already taken.
func (r repository) addInvite(ctx context.Context, spaceID, code string, expiresAt time.Time) (bool, error) {
	res, err := r.db.ExecContext(ctx,
		`INSERT INTO invites (space_id, code, expires_at) VALUES ($1, $2, $3) ON CONFLICT (code) DO NOTHING`,
		spaceID, code, expiresAt)
	if err != nil {
		return false, fmt.Errorf("create invite: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("create invite: %w", err)
	}
	return n == 1, nil
}

type invite struct {
	spaceID string
	live    bool
}

// invite returns ErrInvalidInvite for a code that names nothing.
func (r repository) invite(ctx context.Context, code string) (invite, error) {
	var i invite
	err := r.db.QueryRowContext(ctx,
		`SELECT space_id, expires_at > now() FROM invites WHERE code = $1`,
		code).Scan(&i.spaceID, &i.live)
	if errors.Is(err, sql.ErrNoRows) {
		return invite{}, ErrInvalidInvite
	}
	if err != nil {
		return invite{}, fmt.Errorf("read invite: %w", err)
	}
	return i, nil
}

// preview returns what a live code opens. A full space is not worth showing.
func (r repository) preview(ctx context.Context, code string) (Preview, error) {
	var p Preview
	err := r.db.QueryRowContext(ctx,
		`SELECT u.name, COALESCE(s.name, ''), (SELECT count(*) FROM space_members WHERE space_id = s.id AND left_at IS NULL) AS members
		 FROM invites i JOIN spaces s ON s.id = i.space_id JOIN users u ON u.id = `+owner+`
		 WHERE i.code = $1 AND i.expires_at > now()`, code).Scan(&p.InviterName, &p.SpaceName, &p.Members)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && p.Members >= maxMembers) {
		return Preview{}, ErrInvalidInvite
	}
	if err != nil {
		return Preview{}, fmt.Errorf("look up invite: %w", err)
	}
	return p, nil
}

// leave reports false if the person was not in the space.
func (r repository) leave(ctx context.Context, spaceID, userID string) (bool, error) {
	res, err := r.db.ExecContext(ctx,
		`UPDATE space_members SET left_at = now() WHERE space_id = $1 AND user_id = $2 AND left_at IS NULL`, spaceID, userID)
	if err != nil {
		return false, fmt.Errorf("leave space: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("leave space: %w", err)
	}
	return n == 1, nil
}

// everySpace returns the spaces the person is or was in.
func (r repository) everySpace(ctx context.Context, userID string) ([]string, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT space_id FROM space_members WHERE user_id = $1`, userID)
	if err != nil {
		return nil, fmt.Errorf("read spaces: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("read spaces: %w", err)
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read spaces: %w", err)
	}
	return ids, nil
}

// deleteUser takes everything that refers to the person with it.
func (r repository) deleteUser(ctx context.Context, userID string) error {
	if _, err := r.db.ExecContext(ctx, `DELETE FROM users WHERE id = $1`, userID); err != nil {
		return fmt.Errorf("delete person: %w", err)
	}
	return nil
}
