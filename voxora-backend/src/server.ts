import { buildApp } from './app.js';
import { config } from './config.js';
import { createDatabase } from './db/index.js';

async function main() {
  const db = createDatabase();
  const app = buildApp({ db });

  try {
    const address = await app.listen({
      port: config.PORT,
      host: config.HOST,
    });
    console.log(`[Voxora Backend] Server listening at ${address}`);
    console.log(
      `[Voxora Backend] Database mode: ${
        config.DATABASE_URL ? 'PostgreSQL (Supabase)' : 'In-Memory Simulation'
      }`
    );
  } catch (err) {
    console.error('[Voxora Backend] Error starting server:', err);
    process.exit(1);
  }

  const shutdown = async () => {
    console.log('\n[Voxora Backend] Gracefully shutting down...');
    await app.close();
    await db.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
