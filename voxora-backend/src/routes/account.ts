import { FastifyPluginAsync } from 'fastify';
import { AuthService } from '../services/auth.service.js';
import { IDatabase } from '../db/index.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createAccountRoutes(
  authService: AuthService,
  db: IDatabase
): FastifyPluginAsync {
  const authenticate = createAuthMiddleware(authService);

  return async (fastify) => {
    // 1. Get current account details (registration date, number)
    fastify.get('/v1/accounts/me', {
      preHandler: authenticate,
      handler: async (request, reply) => {
        const number = request.userNumber!;
        const account = await db.getAccount(number);

        if (!account) {
          return reply.status(404).send({
            error: 'Not Found',
            message: 'Account not found or has been retired',
          });
        }

        return reply.status(200).send({
          number: account.number,
          registeredAt: account.registeredAt.toISOString(),
          discoverable: account.discoverable,
        });
      },
    });

    // 2. Delete account permanently (atomic retirement of number & cascade wipe)
    fastify.delete('/v1/accounts/me', {
      preHandler: authenticate,
      handler: async (request, reply) => {
        const number = request.userNumber!;
        const success = await db.deleteAccount(number);

        if (!success) {
          return reply.status(404).send({
            error: 'Not Found',
            message: 'Account not found or already retired',
          });
        }

        return reply.status(200).send({
          ok: true,
          message: 'Account deleted and number retired successfully',
        });
      },
    });
  };
}
