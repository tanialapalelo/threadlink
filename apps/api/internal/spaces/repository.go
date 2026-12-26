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
// one-space rule holds. It does not block rows that only refer to the person.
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

// currentSpace returns the ID of the space this person is in, or "".
func (r repository) currentSpace(ctx context.Context, userID string) (string, error) {
	var id string
	err := r.db.QueryRowContext(ctx,
		`SELECT space_id FROM space_members WHERE user_id = $1 AND left_at IS NULL`, userID).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("read membership: %w", err)
	}
	return id, nil
}

// membership reports whether the person is a current member, and if so whether
// the space is closed.
func (r repository) membership(ctx context.Context, spaceID, userID string) (closed bool, err error) {
	err = r.db.QueryRowContext(ctx,
		`SELECT s.closed_at IS NOT NULL FROM spaces s
		 JOIN space_members m ON m.space_id = s.id
		 WHERE s.id = $1 AND m.user_id = $2 AND m.left_at IS NULL`,
		spaceID, userID).Scan(&closed)
	if errors.Is(err, sql.ErrNoRows) {
		return false, ErrNotFound
	}
	if err != nil {
		return false, fmt.Errorf("check membership: %w", err)
	}
	return closed, nil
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

// counts returns whether the space is closed and how many people have ever
// been in it. A space that does not exist is ErrNotFound.
func (r repository) counts(ctx context.Context, spaceID string) (closed bool, members int, err error) {
	err = r.db.QueryRowContext(ctx,
		`SELECT closed_at IS NOT NULL, (SELECT count(*) FROM space_members WHERE space_id = s.id)
		 FROM spaces s WHERE id = $1`, spaceID).Scan(&closed, &members)
	if errors.Is(err, sql.ErrNoRows) {
		return false, 0, ErrNotFound
	}
	if err != nil {
		return false, 0, fmt.Errorf("read space: %w", err)
	}
	return closed, members, nil
}

func (r repository) createSpace(ctx context.Context, name, userID string) (string, error) {
	var id string
	err := r.db.QueryRowContext(ctx,
		`INSERT INTO spaces (name, created_by) VALUES (NULLIF($1, ''), $2) RETURNING id`,
		name, userID).Scan(&id)
	if err != nil {
		return "", fmt.Errorf("create space: %w", err)
	}
	return id, nil
}

// addMember puts the person in the free slot.
func (r repository) addMember(ctx context.Context, spaceID, userID string) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO space_members (space_id, user_id, slot)
		 SELECT $1, $2, CASE WHEN EXISTS (SELECT 1 FROM space_members WHERE space_id = $1 AND slot = 1)
		                THEN 2 ELSE 1 END`,
		spaceID, userID)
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

// rename changes the name of an open space and reports whether it did.
func (r repository) rename(ctx context.Context, spaceID, name string) (bool, error) {
	res, err := r.db.ExecContext(ctx,
		`UPDATE spaces SET name = NULLIF($2, ''), changed_at = clock_timestamp() WHERE id = $1 AND closed_at IS NULL`,
		spaceID, name)
	if err != nil {
		return false, fmt.Errorf("rename space: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("rename space: %w", err)
	}
	return n == 1, nil
}

// touch records that something in the space changed.
func (r repository) touch(ctx context.Context, spaceID string) error {
	return TouchClosed(ctx, r.db, spaceID)
}

// Touch records that something in the space changes, and refuses if the space
// is closed or gone. Call it first in the transaction of every write: it also
// makes the write and closing the space wait for each other.
func Touch(ctx context.Context, q db.Querier, spaceID string) error {
	var closed bool
	err := q.QueryRowContext(ctx,
		`UPDATE spaces SET changed_at = clock_timestamp() WHERE id = $1 RETURNING closed_at IS NOT NULL`, spaceID).Scan(&closed)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return ErrNotFound
	case err != nil:
		return fmt.Errorf("mark space changed: %w", err)
	case closed:
		return ErrClosed
	}
	return nil
}

// TouchClosed is Touch for the writes that a closed space still accepts.
func TouchClosed(ctx context.Context, q db.Querier, spaceID string) error {
	err := Touch(ctx, q, spaceID)
	if errors.Is(err, ErrClosed) {
		return nil
	}
	return err
}

// hasLinks reports whether the space holds any link.
func (r repository) hasLinks(ctx context.Context, spaceID string) (bool, error) {
	var has bool
	if err := r.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM links WHERE space_id = $1)`, spaceID).Scan(&has); err != nil {
		return false, fmt.Errorf("look for links: %w", err)
	}
	return has, nil
}

// space reads a space as userID sees it.
func (r repository) space(ctx context.Context, spaceID, userID string) (Space, error) {
	s := Space{ID: spaceID, Members: []Member{}}
	err := r.db.QueryRowContext(ctx,
		`SELECT name, closed_at IS NOT NULL FROM spaces WHERE id = $1`, spaceID).Scan(&s.Name, &s.Closed)
	if errors.Is(err, sql.ErrNoRows) {
		return Space{}, ErrNotFound
	}
	if err != nil {
		return Space{}, fmt.Errorf("read space: %w", err)
	}

	rows, err := r.db.QueryContext(ctx,
		`SELECT u.name, u.id = $2, m.slot, m.joined_at FROM space_members m JOIN users u ON u.id = m.user_id
		 WHERE m.space_id = $1 AND m.left_at IS NULL ORDER BY m.slot`, spaceID, userID)
	if err != nil {
		return Space{}, fmt.Errorf("read members: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var m Member
		if err := rows.Scan(&m.Name, &m.You, &m.Slot, &m.JoinedAt); err != nil {
			return Space{}, fmt.Errorf("read member: %w", err)
		}
		s.Members = append(s.Members, m)
	}
	if err := rows.Err(); err != nil {
		return Space{}, fmt.Errorf("read members: %w", err)
	}

	if s.Closed {
		// The left join keeps the row when that person deleted their account.
		var left Left
		err := r.db.QueryRowContext(ctx,
			`SELECT COALESCE(u.name, ''), s.closed_at FROM spaces s
			 LEFT JOIN space_members m ON m.space_id = s.id AND m.left_at IS NOT NULL
			 LEFT JOIN users u ON u.id = m.user_id
			 WHERE s.id = $1 LIMIT 1`, spaceID).Scan(&left.Name, &left.At)
		if errors.Is(err, sql.ErrNoRows) {
			return Space{}, ErrNotFound // the last person left just now
		}
		if err != nil {
			return Space{}, fmt.Errorf("read who left: %w", err)
		}
		s.Left = &left
	}
	if s.Closed || len(s.Members) >= maxMembers {
		return s, nil
	}
	var invite Invite
	err = r.db.QueryRowContext(ctx,
		`SELECT code, expires_at FROM invites
		 WHERE space_id = $1 AND used_at IS NULL AND expires_at > now()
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

// replaceInvite drops the space's unused codes and stores a new one. It
// reports false if the code is already taken.
func (r repository) replaceInvite(ctx context.Context, spaceID, code string, expiresAt time.Time) (bool, error) {
	if _, err := r.db.ExecContext(ctx, `DELETE FROM invites WHERE space_id = $1 AND used_at IS NULL`, spaceID); err != nil {
		return false, fmt.Errorf("drop old invite: %w", err)
	}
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
	// live is false once the code is used or expired.
	live bool
}

// invite returns ErrInvalidInvite for a code that names nothing.
func (r repository) invite(ctx context.Context, code string) (invite, error) {
	var i invite
	err := r.db.QueryRowContext(ctx,
		`SELECT space_id, used_at IS NULL AND expires_at > now() FROM invites WHERE code = $1`,
		code).Scan(&i.spaceID, &i.live)
	if errors.Is(err, sql.ErrNoRows) {
		return invite{}, ErrInvalidInvite
	}
	if err != nil {
		return invite{}, fmt.Errorf("read invite: %w", err)
	}
	return i, nil
}

func (r repository) useInvite(ctx context.Context, code string) error {
	if _, err := r.db.ExecContext(ctx, `UPDATE invites SET used_at = now() WHERE code = $1`, code); err != nil {
		return fmt.Errorf("use invite: %w", err)
	}
	return nil
}

// preview returns who invites to the space, and its name, for a live code.
func (r repository) preview(ctx context.Context, code string) (inviter string, spaceName *string, err error) {
	err = r.db.QueryRowContext(ctx,
		`SELECT u.name, s.name FROM invites i
		 JOIN spaces s ON s.id = i.space_id AND s.closed_at IS NULL
		 JOIN space_members m ON m.space_id = s.id AND m.left_at IS NULL
		 JOIN users u ON u.id = m.user_id
		 WHERE i.code = $1 AND i.used_at IS NULL AND i.expires_at > now()
		   AND (SELECT count(*) FROM space_members WHERE space_id = s.id) < $2
		 LIMIT 1`, code, maxMembers).Scan(&inviter, &spaceName)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil, ErrInvalidInvite
	}
	if err != nil {
		return "", nil, fmt.Errorf("look up invite: %w", err)
	}
	return inviter, spaceName, nil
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

func (r repository) isEmpty(ctx context.Context, spaceID string) (bool, error) {
	var empty bool
	err := r.db.QueryRowContext(ctx,
		`SELECT NOT EXISTS (SELECT 1 FROM space_members WHERE space_id = $1 AND left_at IS NULL)`, spaceID).Scan(&empty)
	if err != nil {
		return false, fmt.Errorf("count who stays: %w", err)
	}
	return empty, nil
}

func (r repository) close(ctx context.Context, spaceID string) error {
	_, err := r.db.ExecContext(ctx,
		`UPDATE spaces SET closed_at = COALESCE(closed_at, now()), changed_at = clock_timestamp() WHERE id = $1`, spaceID)
	if err != nil {
		return fmt.Errorf("close space: %w", err)
	}
	return nil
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

func (r repository) touchAll(ctx context.Context, spaceIDs []string) error {
	_, err := r.db.ExecContext(ctx, `UPDATE spaces SET changed_at = clock_timestamp() WHERE id = ANY($1::uuid[])`, spaceIDs)
	if err != nil {
		return fmt.Errorf("mark spaces changed: %w", err)
	}
	return nil
}
