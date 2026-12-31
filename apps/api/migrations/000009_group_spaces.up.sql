-- Spaces for up to 20 people, and as many spaces per person as they need.
ALTER TABLE space_members DROP CONSTRAINT space_members_slot_check;
ALTER TABLE space_members ADD CONSTRAINT space_members_slot_check CHECK (slot BETWEEN 1 AND 20);

-- Somebody who leaves frees their slot, so the limit is on who is in it now.
ALTER TABLE space_members DROP CONSTRAINT space_members_space_id_slot_key;
CREATE UNIQUE INDEX space_members_slot ON space_members (space_id, slot) WHERE left_at IS NULL;

-- With more than one space, each needs a name.
UPDATE spaces s SET name = left(COALESCE(
    (SELECT string_agg(split_part(btrim(u.name), ' ', 1), ' & ' ORDER BY m.slot)
     FROM space_members m JOIN users u ON u.id = m.user_id WHERE m.space_id = s.id AND m.left_at IS NULL),
    'Our space'), 60)
WHERE name IS NULL;

-- Leaving no longer closes a space for the others.
UPDATE spaces SET closed_at = NULL WHERE closed_at IS NOT NULL;

-- A code now lets in more than one person, so it is longer. The short ones end.
DELETE FROM invites;

-- A person can write more than one note on a link.
ALTER TABLE notes ADD COLUMN id UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE notes DROP CONSTRAINT notes_pkey;
ALTER TABLE notes ADD PRIMARY KEY (id);
CREATE INDEX notes_link ON notes (link_id, created_at, id);
