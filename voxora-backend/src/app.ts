import fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import fastifyWebsocket from '@fastify/websocket';
import { IDatabase, createDatabase } from './db/index.js';
import { AuthService } from './services/auth.service.js';
import { NumberService } from './services/number.service.js';
import { QueueService } from './services/queue.service.js';
import { BlockService } from './services/block.service.js';
import { FcmService } from './services/fcm.service.js';
import { CleanupService } from './services/cleanup.service.js';
import { ConnectionManager, connectionManager as defaultConnectionManager } from './ws/connection-manager.js';
import { WebSocketHandler } from './ws/handler.js';
import { healthRoutes } from './routes/health.js';
import { createNumberRoutes } from './routes/numbers.js';
import { createAuthRoutes } from './routes/auth.js';
import { createDeviceRoutes } from './routes/devices.js';
import { createBlockRoutes } from './routes/blocks.js';
import { createAccountRoutes } from './routes/account.js';
import { createPrivacyRoutes } from './routes/privacy.js';
import { createMediaRoutes } from './routes/media.js';
import { transcribeRoutes } from './routes/transcribe.js';
import { createWebSocketRoutes } from './routes/ws.js';
import { MediaCleanupService } from './services/mediaCleanup.service.js';

export interface AppOptions {
  db?: IDatabase;
  authService?: AuthService;
  numberService?: NumberService;
  queueService?: QueueService;
  blockService?: BlockService;
  connectionManager?: ConnectionManager;
  fcmService?: FcmService;
  enableRateLimit?: boolean;
  startCleanupJob?: boolean;
}

export function buildApp(options: AppOptions = {}): FastifyInstance {
  const app = fastify({
    logger: false,
  });

  const db = options.db ?? createDatabase();
  const authService = options.authService ?? new AuthService(db);
  const numberService = options.numberService ?? new NumberService(db, authService);
  const queueService = options.queueService ?? new QueueService(db);
  const blockService = options.blockService ?? new BlockService(db);
  const connManager = options.connectionManager ?? defaultConnectionManager;
  const fcm = options.fcmService ?? new FcmService(db);

  const wsHandler = new WebSocketHandler(
    authService,
    queueService,
    blockService,
    fcm,
    db,
    connManager
  );

  // Optional background cleanup job for expired queue items and reservations
  if (options.startCleanupJob !== false) {
    const cleanup = new CleanupService(queueService, db);
    cleanup.start();
    const mediaCleanup = new MediaCleanupService(db);
    mediaCleanup.start();
    app.addHook('onClose', async () => {
      cleanup.stop();
      mediaCleanup.stop();
    });
  }

  // Register CORS
  app.register(cors, {
    origin: '*',
  });

  // Register Rate Limiting (for HTTP endpoints)
  if (options.enableRateLimit !== false) {
    app.register(rateLimit, {
      max: 100,
      timeWindow: '1 minute',
    });
  }

  // Register WebSocket plugin
  app.register(fastifyWebsocket);

  // Register HTTP Endpoints
  app.register(healthRoutes);
  app.register(createNumberRoutes(numberService, authService, db));
  app.register(createAuthRoutes(numberService, authService));
  app.register(createDeviceRoutes(db, authService));
  app.register(createBlockRoutes(blockService, authService));
  app.register(createAccountRoutes(authService, db));
  app.register(createPrivacyRoutes(authService, db));
  app.register(createMediaRoutes(authService, db));
  app.register(transcribeRoutes);

  // Register WebSocket route (/v1/ws)
  app.register(createWebSocketRoutes(wsHandler));

  return app;
}
