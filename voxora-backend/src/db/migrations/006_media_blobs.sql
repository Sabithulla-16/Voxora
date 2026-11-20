-- 006_media_blobs.sql
-- Temporary Media Blobs table for phone <-> Supabase Storage signed transfers

CREATE TABLE IF NOT EXISTS media_blobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_number VARCHAR(32) NOT NULL REFERENCES vox_numbers(number) ON DELETE CASCADE,
  recipient_number VARCHAR(32) NOT NULL REFERENCES vox_numbers(number) ON DELETE CASCADE,
  object_path VARCHAR(255) NOT NULL UNIQUE,
  size_bytes BIGINT NOT NULL,
  ciphertext_sha256 VARCHAR(64),
  status VARCHAR(20) NOT NULL DEFAULT 'pending', -- 'pending' | 'ready' | 'delivered' | 'expired' | 'dropped'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  downloads_count INT NOT NULL DEFAULT 0
);

ALTER TABLE media_blobs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'media_blobs' AND policyname = 'deny_anon_media_access'
  ) THEN
    CREATE POLICY deny_anon_media_access ON media_blobs FOR ALL TO anon USING (false);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_media_blobs_status_expires_at ON media_blobs(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_media_blobs_recipient ON media_blobs(recipient_number);
CREATE INDEX IF NOT EXISTS idx_media_blobs_sender_status ON media_blobs(sender_number, status);
CREATE INDEX IF NOT EXISTS idx_media_blobs_created_at ON media_blobs(created_at);
