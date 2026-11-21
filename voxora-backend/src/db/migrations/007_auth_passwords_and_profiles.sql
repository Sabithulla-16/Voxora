-- ==============================================================================
-- Voxora Migration 007: Password Authentication & Server-Side Public Profiles
-- Replaces device secret with Argon2id password hash, adds public profile attributes,
-- and adds profile_visibility to privacy settings.
-- ==============================================================================

-- 1. Add password_hash and profile columns to vox_numbers
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'vox_numbers' AND column_name = 'password_hash'
    ) THEN
        ALTER TABLE vox_numbers ADD COLUMN password_hash TEXT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'vox_numbers' AND column_name = 'display_name'
    ) THEN
        ALTER TABLE vox_numbers ADD COLUMN display_name TEXT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'vox_numbers' AND column_name = 'about'
    ) THEN
        ALTER TABLE vox_numbers ADD COLUMN about TEXT DEFAULT '';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'vox_numbers' AND column_name = 'avatar_kind'
    ) THEN
        ALTER TABLE vox_numbers ADD COLUMN avatar_kind VARCHAR(16) DEFAULT 'initial';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'vox_numbers' AND column_name = 'avatar_value'
    ) THEN
        ALTER TABLE vox_numbers ADD COLUMN avatar_value VARCHAR(64) DEFAULT 'teal';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'vox_numbers' AND column_name = 'profile_updated_at'
    ) THEN
        ALTER TABLE vox_numbers ADD COLUMN profile_updated_at TIMESTAMPTZ DEFAULT NOW();
    END IF;
END $$;

-- 2. Add profile_visibility to privacy_settings table (default 'everyone')
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'privacy_settings' AND column_name = 'profile_visibility'
    ) THEN
        ALTER TABLE privacy_settings ADD COLUMN profile_visibility VARCHAR(16) NOT NULL DEFAULT 'everyone'
        CHECK (profile_visibility IN ('everyone', 'nobody'));
    END IF;
END $$;
