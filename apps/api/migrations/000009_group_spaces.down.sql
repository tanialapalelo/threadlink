-- Only works while no space has more than two people and nobody wrote two notes
-- on one link.
DROP INDEX notes_link;
ALTER TABLE notes DROP CONSTRAINT notes_pkey;
ALTER TABLE notes ADD PRIMARY KEY (link_id, author_id);
ALTER TABLE notes DROP COLUMN id;

-- The old limit also counted who had left, and knew only slots 1 and 2.
DELETE FROM space_members WHERE left_at IS NOT NULL;
DROP INDEX space_members_slot;
UPDATE space_members m SET slot = n.slot
FROM (SELECT space_id, user_id, row_number() OVER (PARTITION BY space_id ORDER BY slot) AS slot FROM space_members) n
WHERE n.space_id = m.space_id AND n.user_id = m.user_id;
ALTER TABLE space_members ADD CONSTRAINT space_members_space_id_slot_key UNIQUE (space_id, slot);
ALTER TABLE space_members DROP CONSTRAINT space_members_slot_check;
ALTER TABLE space_members ADD CONSTRAINT space_members_slot_check CHECK (slot IN (1, 2));
