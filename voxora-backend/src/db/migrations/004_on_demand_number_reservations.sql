-- ==============================================================================
-- Voxora Migration 004: On-Demand Number Reservations & Elimination of Pre-Generated Pool
-- Shifts availability model: unheld/expired rows are available; rows created on demand.
-- ==============================================================================

-- 1. Purge all pre-generated unused 'available' numbers
DELETE FROM vox_numbers 
WHERE status = 'available';

-- 2. Purge any stale/expired reserved numbers so they immediately return to the available namespace
DELETE FROM vox_numbers 
WHERE status = 'reserved' 
  AND reserved_until IS NOT NULL 
  AND reserved_until < NOW();

-- 3. Add reservation_token_hash column if not exists (SHA-256 hex digest)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'vox_numbers' AND column_name = 'reservation_token_hash'
    ) THEN
        ALTER TABLE vox_numbers ADD COLUMN reservation_token_hash VARCHAR(64);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'vox_numbers' AND column_name = 'reserved_by_ip'
    ) THEN
        ALTER TABLE vox_numbers ADD COLUMN reserved_by_ip VARCHAR(45);
    END IF;
END $$;

-- 4. Update status check constraint to enforce: reserved | taken | retired
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'vox_numbers_status_check'
    ) THEN
        ALTER TABLE vox_numbers DROP CONSTRAINT vox_numbers_status_check;
    END IF;

    ALTER TABLE vox_numbers ADD CONSTRAINT vox_numbers_status_check 
    CHECK (status IN ('reserved', 'taken', 'retired'));
END $$;

-- 5. Drop old index and recreate optimized partial indexes for on-demand lookups and reservations
DROP INDEX IF EXISTS idx_vox_numbers_reservation;

CREATE INDEX IF NOT EXISTS idx_vox_numbers_status_expiry 
ON vox_numbers (status, reserved_until) 
WHERE status = 'reserved';

CREATE INDEX IF NOT EXISTS idx_vox_numbers_token_hash 
ON vox_numbers (reservation_token_hash) 
WHERE reservation_token_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vox_numbers_reserved_by_ip 
ON vox_numbers (reserved_by_ip, status, reserved_until) 
WHERE status = 'reserved';
