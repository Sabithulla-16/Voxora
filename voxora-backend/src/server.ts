import { buildApp } from './app.js';
import { config } from './config.js';
import { createDatabase } from './db/index.js';
import { connectionManager } from './ws/connection-manager.js';
import { getStorageService } from './services/storage.service.js';
import { CallService } from './services/call.service.js';
import { QueueService } from './services/queue.service.js';
import { BlockService } from './services/block.service.js';
import { FcmService } from './services/fcm.service.js';

async function main() {
  const db = createDatabase();
  const queueService = new QueueService(db);
  const blockService = new BlockService(db);
  const fcmService = new FcmService(db);
  const callService = new CallService(db, queueService, blockService, fcmService, connectionManager);

  const app = buildApp({ db, connectionManager, queueService, blockService, fcmService, callService });

  const port = Number(process.env.PORT) || config.PORT;
  const host = config.HOST;

  try {
    const address = await app.listen({
      port,
      host,
    });
    console.log(`[Voxora Backend] Server listening on ${host}:${port} (${address})`);
    console.log(
      `[Voxora Backend] Database mode: ${
        config.DATABASE_URL ? 'PostgreSQL (Supabase via connection pooler)' : 'In-Memory Simulation'
      }`
    );

    // Ensure Supabase private media bucket exists (auto-created if absent)
    getStorageService().ensureBucket?.().catch(() => {});
  } catch (err) {
    console.error('[Voxora Backend] Fatal error starting server:', err);
    process.exit(1);
  }

  let isShuttingDown = false;
  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`\n[Voxora Backend] Received ${signal}. Commencing graceful shutdown...`);

    try {
      // 0. End all active calls cleanly with clear reason
      console.log('[Voxora Backend] Ending active calls fail-safe...');
      callService.closeAll('failed');

      // 1. Close WebSockets with code 1012 ("Service Restart") to notify mobile clients
      console.log('[Voxora Backend] Closing active WebSocket sessions (code 1012 - Service Restart)...');
      connectionManager.closeAll(1012, 'Server restarting');

      // 2. Stop accepting new HTTP requests and finish in-flight work
      console.log('[Voxora Backend] Stopping HTTP server and waiting for in-flight requests...');
      await app.close();

      // 3. Close database connection pool
      console.log('[Voxora Backend] Closing database connection pool...');
      await db.close();

      console.log('[Voxora Backend] Graceful shutdown completed cleanly.');
      process.exit(0);
    } catch (shutdownErr) {
      console.error('[Voxora Backend] Error during graceful shutdown:', shutdownErr);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();
