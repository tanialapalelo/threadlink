-- The app makes the ID, so sending the same link again after a lost answer
-- does not add it twice.
CREATE TABLE links (
    id UUID PRIMARY KEY,
    space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    url TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    thumbnail_url TEXT NOT NULL DEFAULT '',
    domain TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('video', 'reel', 'podcast', 'article', 'image', 'link')),
    preview_pending BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX links_newest ON links (space_id, created_at DESC, id DESC);
CREATE INDEX links_sender ON links (sender_id);

CREATE TABLE notes (
    link_id UUID NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    text TEXT NOT NULL CHECK (char_length(text) BETWEEN 1 AND 1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (link_id, author_id)
);

CREATE INDEX notes_author ON notes (author_id);

CREATE TABLE link_views (
    link_id UUID NOT NULL REFERENCES links(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (link_id, user_id)
);

CREATE INDEX link_views_user ON link_views (user_id);

-- Work to do after the answer is sent. A copy of the API takes a job by
-- moving run_at ahead; if that copy stops, the job comes up again.
CREATE TABLE jobs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind TEXT NOT NULL,
    payload JSONB NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX jobs_next ON jobs (run_at);
