-- ==============================================================================
-- Voxora Messaging Migration 002
-- Creates message_queue and blocks tables with RLS and idempotency constraints.
-- ==============================================================================

-- 1. Create message_queue table for offline delivery and crash recovery
CREATE TABLE IF NOT EXISTS message_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id VARCHAR(64) NOT NULL,
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('message', 'receipt')),
    sender_number VARCHAR(32) NOT NULL,
    recipient_number VARCHAR(32) NOT NULL,
    ciphertext TEXT NOT NULL,
    ciphertext_hash VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '7 days',
    CONSTRAINT uq_message_queue_idempotency UNIQUE(sender_number, message_id, kind)
);

-- Index for fast recipient sync ordered by oldest first
CREATE INDEX IF NOT EXISTS idx_message_queue_recipient_created 
ON message_queue (recipient_number, created_at ASC);

-- Index for scheduled hourly expiration cleanup job
CREATE INDEX IF NOT EXISTS idx_message_queue_expires_at 
ON message_queue (expires_at);

-- 2. Create blocks table for blocking contacts
CREATE TABLE IF NOT EXISTS blocks (
    blocker_number VARCHAR(32) NOT NULL,
    blocked_number VARCHAR(32) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (blocker_number, blocked_number)
);

CREATE INDEX IF NOT EXISTS idx_blocks_blocked_number 
ON blocks (blocked_number);

-- 3. Enable Row Level Security (RLS) on new tables; deny-all for anon/public
ALTER TABLE message_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE blocks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON message_queue FROM anon, authenticated;
REVOKE ALL ON blocks FROM anon, authenticated;

DROP POLICY IF EXISTS "Deny all anon on message_queue" ON message_queue;
CREATE POLICY "Deny all anon on message_queue" ON message_queue FOR ALL TO anon USING (false);

DROP POLICY IF EXISTS "Deny all anon on blocks" ON blocks;
CREATE POLICY "Deny all anon on blocks" ON blocks FOR ALL TO anon USING (false);
