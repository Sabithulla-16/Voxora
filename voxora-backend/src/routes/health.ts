import { FastifyPluginAsync } from 'fastify';
import { IDatabase } from '../db/index.js';

export function createHealthRoutes(db: IDatabase): FastifyPluginAsync {
  return async (fastify) => {
    // Fast, lightweight health check endpoint for Render monitoring and wake-up pings
    fastify.get('/health', async () => {
      return { status: 'ok' };
    });

    // Deep diagnostics endpoint that checks database connectivity
    fastify.get('/health/deep', async (_request, reply) => {
      try {
        await db.cleanupExpiredReservations();
        return {
          status: 'ok',
          database: 'connected',
          timestamp: new Date().toISOString(),
        };
      } catch (err: any) {
        return reply.status(503).send({
          status: 'error',
          database: 'disconnected',
          error: err?.message || 'Database connectivity check failed',
          timestamp: new Date().toISOString(),
        });
      }
    });
  };
}

// Default export for backwards compatibility
export const healthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/health', async () => {
    return { status: 'ok' };
  });
};
