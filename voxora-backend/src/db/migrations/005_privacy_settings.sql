-- ==============================================================================
-- Voxora Migration 005: Privacy Settings & Presence Control
-- Creates privacy_settings table for granular control over last seen, online presence,
-- typing indicators, and discoverability.
-- ==============================================================================

-- 1. Create privacy_settings table
CREATE TABLE IF NOT EXISTS privacy_settings (
    number VARCHAR(32) PRIMARY KEY REFERENCES vox_numbers(number) ON DELETE CASCADE,
    last_seen_visibility VARCHAR(16) NOT NULL DEFAULT 'everyone' CHECK (last_seen_visibility IN ('everyone', 'nobody')),
    online_visibility VARCHAR(32) NOT NULL DEFAULT 'everyone' CHECK (online_visibility IN ('everyone', 'same_as_last_seen')),
    typing_enabled BOOLEAN NOT NULL DEFAULT true,
    discoverable BOOLEAN NOT NULL DEFAULT true
);

-- 2. Populate privacy_settings from existing vox_numbers if not present
INSERT INTO privacy_settings (number, discoverable, last_seen_visibility, online_visibility, typing_enabled)
SELECT 
    number,
    COALESCE(discoverable, true),
    'everyone',
    'everyone',
    true
FROM vox_numbers
ON CONFLICT (number) DO NOTHING;

-- 3. Enable Row Level Security (RLS) on privacy_settings; deny-all for anon/public
ALTER TABLE privacy_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON privacy_settings FROM anon, authenticated;

DROP POLICY IF EXISTS "Deny all anon on privacy_settings" ON privacy_settings;
CREATE POLICY "Deny all anon on privacy_settings" ON privacy_settings FOR ALL TO anon USING (false);
