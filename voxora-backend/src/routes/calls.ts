import { FastifyInstance } from 'fastify';
import { ITurnService } from '../services/turn.service.js';
import { AuthService } from '../services/auth.service.js';
import { CallService } from '../services/call.service.js';
import { IDatabase } from '../db/index.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createCallsRoutes(
  turnService: ITurnService,
  authService: AuthService,
  db: IDatabase,
  callService?: CallService
) {
  const requireAuth = createAuthMiddleware(authService);

  return async function callsRoutes(app: FastifyInstance) {
    /**
     * GET /v1/calls/:callId
     * Returns metadata for an active or recent call so a waking headless worker can
     * fetch caller details fast without waiting for WebSocket handshake.
     */
    app.get(
      '/v1/calls/:callId',
      {
        preHandler: [requireAuth],
      },
      async (request, reply) => {
        const { callId } = request.params as { callId: string };
        const activeCall = callService?.getCall(callId);

        if (!activeCall) {
          return reply.status(200).send({
            callId,
            state: 'ended',
          });
        }

        const callerProfile = await db.getProfile(activeCall.caller).catch(() => null);

        return reply.status(200).send({
          callId: activeCall.callId,
          from: activeCall.caller,
          callerName: callerProfile?.displayName || activeCall.caller,
          kind: activeCall.kind,
          state: activeCall.state,
          createdAt: activeCall.createdAt.toISOString(),
        });
      }
    );

    /**
     * POST /v1/calls/:callId/end
     * Allows background/headless decline or end without keeping WebSocket connection open.
     */
    app.post(
      '/v1/calls/:callId/end',
      {
        preHandler: [requireAuth],
      },
      async (request, reply) => {
        const { callId } = request.params as { callId: string };
        const body = (request.body as any) || {};
        const reason = body.reason === 'declined' ? 'declined' : 'ended';
        callService?.endCall(callId, reason);
        return reply.status(200).send({ success: true, callId, state: 'ended' });
      }
    );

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
