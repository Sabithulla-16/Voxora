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
import { healthRoutes, createHealthRoutes } from './routes/health.js';
import { createNumberRoutes } from './routes/numbers.js';
import { createAuthRoutes } from './routes/auth.js';
import { createDeviceRoutes } from './routes/devices.js';
import { createBlockRoutes } from './routes/blocks.js';
import { createAccountRoutes } from './routes/account.js';
import { createPrivacyRoutes } from './routes/privacy.js';
import { createProfileRoutes } from './routes/profile.js';
import { createMediaRoutes } from './routes/media.js';
import { transcribeRoutes } from './routes/transcribe.js';
import { createCallsRoutes } from './routes/calls.js';
import { createWebSocketRoutes } from './routes/ws.js';
import { MediaCleanupService } from './services/mediaCleanup.service.js';
import { CallService } from './services/call.service.js';
import { ITurnService, turnService as defaultTurnService } from './services/turn.service.js';
import { config } from './config.js';

export interface AppOptions {
  db?: IDatabase;
  authService?: AuthService;
  numberService?: NumberService;
  queueService?: QueueService;
  blockService?: BlockService;
  connectionManager?: ConnectionManager;
  fcmService?: FcmService;
  callService?: CallService;
  turnService?: ITurnService;
  enableRateLimit?: boolean;
  startCleanupJob?: boolean;
}

export function buildApp(options: AppOptions = {}): FastifyInstance {
  const app = fastify({
    logger: false,
    trustProxy: true, // Enable trustProxy so request.ip is real client IP behind Render proxy
  });

  // Request logging: method, path, status, and duration only (no tokens, payloads, or secrets)
  app.addHook('onRequest', (request, _reply, done) => {
    (request.raw as any).__startTime = Date.now();
    done();
  });

  app.addHook('onResponse', (request, reply, done) => {
    const startTime = (request.raw as any).__startTime;
    const duration = startTime ? Date.now() - startTime : 0;
    // Log only method, url (path), status code, and duration
    console.log(`[HTTP] ${request.method} ${request.url} ${reply.statusCode} (${duration}ms)`);
    done();
  });

  const db = options.db ?? createDatabase();
  const authService = options.authService ?? new AuthService(db);
  const numberService = options.numberService ?? new NumberService(db, authService);
  const queueService = options.queueService ?? new QueueService(db);
  const blockService = options.blockService ?? new BlockService(db);
  const connManager = options.connectionManager ?? defaultConnectionManager;
  const fcm = options.fcmService ?? new FcmService(db);
  const callService =
    options.callService ?? new CallService(db, queueService, blockService, fcm, connManager);
  const turn = options.turnService ?? defaultTurnService;

  const wsHandler = new WebSocketHandler(
    authService,
    queueService,
    blockService,
    fcm,
    db,
    connManager,
    callService
  );

  // Background cleanup job for expired queue items and reservations
  if (options.startCleanupJob !== false) {
    const cleanup = new CleanupService(queueService, db);
    cleanup.start();
    // Run initial cleanup non-blocking so startup finishes immediately
    cleanup.runOnce().catch(() => {});

    const mediaCleanup = new MediaCleanupService(db);
    mediaCleanup.start();

    app.addHook('onClose', async () => {
      cleanup.stop();
      mediaCleanup.stop();
      callService.closeAll('failed');
    });
  }

  // Register CORS (permissive for mobile clients)
  app.register(cors, {
    origin: config.CORS_ORIGIN || '*',
  });

  // Register Rate Limiting (keys on real client IP due to trustProxy)
  if (options.enableRateLimit !== false) {
    app.register(rateLimit, {
      max: 100,
      timeWindow: '1 minute',
    });
  }

  // Register WebSocket plugin
  app.register(fastifyWebsocket);

  // Register HTTP Endpoints
  app.register(createHealthRoutes(db));
  app.register(createNumberRoutes(numberService, authService, db));
  app.register(createAuthRoutes(numberService, authService));
  app.register(createDeviceRoutes(db, authService));
  app.register(createBlockRoutes(blockService, authService));
  app.register(createAccountRoutes(authService, db));
  app.register(createPrivacyRoutes(authService, db));
  app.register(createProfileRoutes(numberService, authService));
  app.register(createMediaRoutes(authService, db));
  app.register(transcribeRoutes);
  app.register(createCallsRoutes(turn, authService, db, callService));

  // Register WebSocket route (/v1/ws)
  app.register(createWebSocketRoutes(wsHandler));

  return app;
}
