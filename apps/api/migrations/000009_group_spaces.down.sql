-- Only works while no space has more than two people and nobody wrote two notes
-- on one link.
DROP INDEX notes_link;
ALTER TABLE notes DROP CONSTRAINT notes_pkey;
ALTER TABLE notes ADD PRIMARY KEY (link_id, author_id);
ALTER TABLE notes DROP COLUMN id;

DROP INDEX space_members_slot;
ALTER TABLE space_members ADD CONSTRAINT space_members_space_id_slot_key UNIQUE (space_id, slot);
ALTER TABLE space_members DROP CONSTRAINT space_members_slot_check;
ALTER TABLE space_members ADD CONSTRAINT space_members_slot_check CHECK (slot IN (1, 2));
