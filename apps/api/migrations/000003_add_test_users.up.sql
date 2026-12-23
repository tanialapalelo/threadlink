-- A person signs in either with Google or, only where TEST_LOGIN=true, by a
-- test name. Never both, so a test person can never be a Google account.
ALTER TABLE users ALTER COLUMN google_sub DROP NOT NULL;
ALTER TABLE users ADD COLUMN test_name TEXT UNIQUE;
ALTER TABLE users ADD CONSTRAINT users_one_sign_in CHECK ((google_sub IS NULL) <> (test_name IS NULL));
