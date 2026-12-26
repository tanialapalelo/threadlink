-- What a site said about a link, kept for 24 hours. The key is a hash of the
-- address, because addresses are long and can be private.
CREATE TABLE link_previews (
    url_hash BYTEA PRIMARY KEY,
    title TEXT NOT NULL,
    thumbnail_url TEXT NOT NULL,
    type TEXT NOT NULL,
    fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX link_previews_age ON link_previews (fetched_at);
