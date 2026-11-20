import { FastifyPluginAsync } from 'fastify';
import { IDatabase } from '../db/index.js';
import { PushTokenBodySchema } from '../schemas/index.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { AuthService } from '../services/auth.service.js';

export function createDeviceRoutes(
  db: IDatabase,
  authService: AuthService
): FastifyPluginAsync {
  const authenticate = createAuthMiddleware(authService);

  return async (fastify) => {
    fastify.put('/v1/devices/push-token', {
      preHandler: authenticate,
      handler: async (request, reply) => {
        const userNumber = request.userNumber;
        if (!userNumber) {
          return reply.status(401).send({
            error: 'Unauthorized',
          });
        }

        const parseResult = PushTokenBodySchema.safeParse(request.body);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            details: parseResult.error.flatten(),
          });
        }

        const { fcmToken } = parseResult.data;

        // Update in database (never log fcmToken)
        const updated = await db.updateFcmToken(userNumber, fcmToken);
        if (!updated) {
          return reply.status(404).send({
            error: 'Not Found',
            message: 'User number not found',
          });
        }

        return reply.status(200).send({
          success: true,
        });
      },
    });
  };
}
