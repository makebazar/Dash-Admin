CREATE TABLE IF NOT EXISTS chat_topics (
    id BIGSERIAL PRIMARY KEY,
    club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
    kind VARCHAR(16) NOT NULL DEFAULT 'topic' CHECK (kind IN ('topic', 'dm')),
    slug VARCHAR(64),
    title VARCHAR(120) NOT NULL,
    description TEXT,
    icon VARCHAR(32) NOT NULL DEFAULT 'hash',
    accent_color VARCHAR(16) NOT NULL DEFAULT 'slate',
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    is_closed BOOLEAN NOT NULL DEFAULT FALSE,
    allowed_roles TEXT[],
    dm_user_a UUID REFERENCES users(id) ON DELETE CASCADE,
    dm_user_b UUID REFERENCES users(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_message_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_topics_club_slug
    ON chat_topics (club_id, slug)
    WHERE slug IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_topics_dm_pair
    ON chat_topics (club_id, LEAST(dm_user_a, dm_user_b), GREATEST(dm_user_a, dm_user_b))
    WHERE kind = 'dm' AND dm_user_a IS NOT NULL AND dm_user_b IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_topics_club_order
    ON chat_topics (club_id, kind, is_pinned DESC, last_message_at DESC NULLS LAST, id ASC);

CREATE TABLE IF NOT EXISTS chat_messages (
    id BIGSERIAL PRIMARY KEY,
    topic_id BIGINT NOT NULL REFERENCES chat_topics(id) ON DELETE CASCADE,
    club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
    sender_id UUID REFERENCES users(id) ON DELETE SET NULL,
    message_type VARCHAR(24) NOT NULL DEFAULT 'text'
        CHECK (message_type IN ('text', 'system', 'shift_card', 'issue_card')),
    body TEXT NOT NULL DEFAULT '',
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    reply_to_id BIGINT REFERENCES chat_messages(id) ON DELETE SET NULL,
    forwarded_from_id BIGINT REFERENCES chat_messages(id) ON DELETE SET NULL,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    requires_ack BOOLEAN NOT NULL DEFAULT FALSE,
    edited_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_topic_id
    ON chat_messages (topic_id, id DESC);

CREATE INDEX IF NOT EXISTS idx_chat_messages_club_created
    ON chat_messages (club_id, created_at DESC);

CREATE TABLE IF NOT EXISTS chat_reactions (
    message_id BIGINT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji VARCHAR(16) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (message_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS chat_read_states (
    topic_id BIGINT NOT NULL REFERENCES chat_topics(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    last_read_message_id BIGINT NOT NULL DEFAULT 0,
    is_muted BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (topic_id, user_id)
);

CREATE TABLE IF NOT EXISTS chat_acknowledgements (
    message_id BIGINT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    acknowledged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (message_id, user_id)
);
