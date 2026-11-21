import { FastifyInstance } from 'fastify';
import { ITurnService } from '../services/turn.service.js';
import { AuthService } from '../services/auth.service.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createCallsRoutes(turnService: ITurnService, authService: AuthService) {
  const requireAuth = createAuthMiddleware(authService);

  return async function callsRoutes(app: FastifyInstance) {
    /**
     * GET /v1/calls/ice-servers
     * Returns ICE server configuration (STUN + TURN) with short-lived credentials.
     * Auth required, rate limited, daily cap per account.
     */
    app.get(
      '/v1/calls/ice-servers',
      {
        preHandler: [requireAuth],
        config: {
          rateLimit: {
            max: 30,
            timeWindow: '1 minute',
          },
        },
      },
      async (request, reply) => {
        const userNumber = request.userNumber!;

        try {
          const result = await turnService.getIceServers(userNumber);
          return reply.status(200).send(result);
        } catch (err: any) {
          if (err.statusCode === 429) {
            return reply.status(429).send({
              error: 'Too Many Requests',
              message: err.message || 'Daily ICE server credential request cap exceeded',
            });
          }

          console.error('[Calls Route] Error fetching ICE servers:', err?.message || err);
          return reply.status(500).send({
            error: 'Internal Server Error',
            message: 'Failed to retrieve ICE servers',
          });
        }
      }
    );
  };
}
