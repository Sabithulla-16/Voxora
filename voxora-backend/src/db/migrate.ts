import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { config } from '../config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runMigration() {
  if (!config.DATABASE_URL) {
    console.log('[Migration] DATABASE_URL is not set. Skipping live Postgres migration.');
    return;
  }

  console.log('[Migration] Connecting to PostgreSQL database...');
  const pool = new pg.Pool({
    connectionString: config.DATABASE_URL,
    ssl: config.DATABASE_URL.includes('supabase.co') ? { rejectUnauthorized: false } : undefined,
  });

  try {
    const migrationsDir = path.join(__dirname, 'migrations');
    const files = fs
      .readdirSync(migrationsDir)
      .filter((file) => file.endsWith('.sql'))
      .sort();

    for (const file of files) {
      const migrationPath = path.join(migrationsDir, file);
      const sql = fs.readFileSync(migrationPath, 'utf8');

      console.log(`[Migration] Executing ${file}...`);
      await pool.query(sql);
      console.log(`[Migration] ${file} applied successfully!`);
    }

    console.log('[Migration] All migrations completed successfully!');
  } catch (err) {
    console.error('[Migration] Migration failed:', err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

runMigration();
