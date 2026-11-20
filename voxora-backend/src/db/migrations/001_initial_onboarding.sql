-- ==============================================================================
-- Voxora Onboarding Migration 001
-- Extends vox_numbers and creates refresh_tokens table with RLS enabled.
-- ==============================================================================

-- 1. Ensure existing vox_numbers table exists
CREATE TABLE IF NOT EXISTS vox_numbers (
    number VARCHAR(32) PRIMARY KEY,
    secret_hash TEXT,
    fcm_token TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Add status and reserved_until columns if they don't already exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'vox_numbers' AND column_name = 'status'
    ) THEN
        ALTER TABLE vox_numbers ADD COLUMN status VARCHAR(16) NOT NULL DEFAULT 'available';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'vox_numbers' AND column_name = 'reserved_until'
    ) THEN
        ALTER TABLE vox_numbers ADD COLUMN reserved_until TIMESTAMPTZ;
    END IF;
END $$;

-- Enforce status values
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'vox_numbers_status_check'
    ) THEN
        ALTER TABLE vox_numbers ADD CONSTRAINT vox_numbers_status_check 
        CHECK (status IN ('available', 'reserved', 'taken'));
    END IF;
END $$;

-- Composite index for fast FOR UPDATE SKIP LOCKED atomic reservation queries
CREATE INDEX IF NOT EXISTS idx_vox_numbers_reservation 
ON vox_numbers (status, reserved_until) 
WHERE status IN ('available', 'reserved');

-- 3. Create refresh_tokens table for rotation and reuse detection
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    number VARCHAR(32) NOT NULL REFERENCES vox_numbers(number) ON DELETE CASCADE,
    family_id UUID NOT NULL,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ,
    replaced_by VARCHAR(64)
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_token_hash ON refresh_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_id ON refresh_tokens(family_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_number ON refresh_tokens(number);

-- 4. Enable Row Level Security (RLS) on all tables; deny-all for anon/public
ALTER TABLE vox_numbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE refresh_tokens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON vox_numbers FROM anon, authenticated;
REVOKE ALL ON refresh_tokens FROM anon, authenticated;

DROP POLICY IF EXISTS "Deny all anon on vox_numbers" ON vox_numbers;
CREATE POLICY "Deny all anon on vox_numbers" ON vox_numbers FOR ALL TO anon USING (false);

DROP POLICY IF EXISTS "Deny all anon on refresh_tokens" ON refresh_tokens;
CREATE POLICY "Deny all anon on refresh_tokens" ON refresh_tokens FOR ALL TO anon USING (false);

-- 5. Seed initial pool discontinued in 004 (numbers created on demand)
