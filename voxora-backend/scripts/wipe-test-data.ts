import pg from 'pg';
import { config } from '../src/config.js';

async function wipeTestData() {
  if (!config.DATABASE_URL) {
    console.log('[Wipe] DATABASE_URL is not set. No PostgreSQL database to wipe.');
    return;
  }

  console.log('[Wipe] Connecting to database to wipe legacy test data...');
  const pool = new pg.Pool({
    connectionString: config.DATABASE_URL,
    ssl: config.DATABASE_URL.includes('supabase') ? { rejectUnauthorized: false } : undefined,
  });

  try {
    await pool.query(`
      TRUNCATE TABLE 
        refresh_tokens, 
        message_queue, 
        blocks, 
        media_blobs, 
        privacy_settings, 
        vox_numbers 
      CASCADE;
    `);
    console.log('[Wipe] Successfully wiped all test accounts, sessions, messages, and privacy rows.');
    console.log('[Wipe] The database is clean and ready for real password-based accounts.');
  } catch (err) {
    console.error('[Wipe] Failed to wipe test data:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

wipeTestData();
