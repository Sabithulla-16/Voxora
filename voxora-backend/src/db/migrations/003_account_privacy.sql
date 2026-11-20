-- ==============================================================================
-- Voxora Migration 003: Account Management & Privacy Settings
-- Retires numbers on deletion and adds discoverability control.
-- ==============================================================================

-- 1. Update vox_numbers_status_check constraint to include 'retired'
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'vox_numbers_status_check'
    ) THEN
        ALTER TABLE vox_numbers DROP CONSTRAINT vox_numbers_status_check;
    END IF;

    ALTER TABLE vox_numbers ADD CONSTRAINT vox_numbers_status_check 
    CHECK (status IN ('available', 'reserved', 'taken', 'retired'));
END $$;

-- 2. Add discoverable column to vox_numbers (default true)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'vox_numbers' AND column_name = 'discoverable'
    ) THEN
        ALTER TABLE vox_numbers ADD COLUMN discoverable BOOLEAN NOT NULL DEFAULT true;
    END IF;
END $$;
