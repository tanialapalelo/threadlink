-- One row per browser that may show notifications. The address belongs to a
-- browser, so whoever signs in there last has it.
CREATE TABLE push_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT UNIQUE NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    -- The key of this server that the browser agreed to. With another one its
    -- messages would be refused.
    server_key TEXT NOT NULL,
    -- The app confirms its device whenever it opens. One that was not confirmed
    -- for as long as a session lasts belongs to nobody who is signed in.
    confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX push_subscriptions_user ON push_subscriptions (user_id, confirmed_at);

-- A person without a row has the defaults.
CREATE TABLE notification_settings (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    links BOOLEAN NOT NULL DEFAULT true,
    notes BOOLEAN NOT NULL DEFAULT true,
    quiet BOOLEAN NOT NULL DEFAULT false,
    quiet_from TIME NOT NULL DEFAULT '22:00',
    quiet_until TIME NOT NULL DEFAULT '07:00',
    timezone TEXT NOT NULL DEFAULT 'UTC'
);
