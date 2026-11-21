import { FastifyPluginAsync } from 'fastify';
import { AuthService } from '../services/auth.service.js';
import { IDatabase } from '../db/index.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { z } from 'zod';

export const UpdatePrivacySchema = z.object({
  discoverable: z.boolean().optional(),
  last_seen_visibility: z.enum(['everyone', 'nobody']).optional(),
  online_visibility: z.enum(['everyone', 'same_as_last_seen']).optional(),
  typing_enabled: z.boolean().optional(),
  profile_visibility: z.enum(['everyone', 'nobody']).optional(),
});

export function createPrivacyRoutes(
  authService: AuthService,
  db: IDatabase
): FastifyPluginAsync {
  const authenticate = createAuthMiddleware(authService);

  return async (fastify) => {
    // 1. Get privacy settings
    fastify.get('/v1/privacy', {
      preHandler: authenticate,
      handler: async (request, reply) => {
        const number = request.userNumber!;
        const settings = await db.getPrivacySettings(number);

        if (!settings) {
          return reply.status(404).send({
            error: 'Not Found',
            message: 'Account not found',
          });
        }

        return reply.status(200).send({
          discoverable: settings.discoverable,
          last_seen_visibility: settings.last_seen_visibility,
          online_visibility: settings.online_visibility,
          typing_enabled: settings.typing_enabled,
          profile_visibility: settings.profile_visibility || 'everyone',
        });
      },
    });

    // 2. Update privacy settings
    fastify.put('/v1/privacy', {
      preHandler: authenticate,
      handler: async (request, reply) => {
        const parseResult = UpdatePrivacySchema.safeParse(request.body);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            details: parseResult.error.flatten(),
          });
        }

        const number = request.userNumber!;
        const updated = await db.updatePrivacySettings(number, parseResult.data);

        if (!updated) {
          return reply.status(404).send({
            error: 'Not Found',
            message: 'Account not found',
          });
        }

        return reply.status(200).send({
          discoverable: updated.discoverable,
          last_seen_visibility: updated.last_seen_visibility,
          online_visibility: updated.online_visibility,
          typing_enabled: updated.typing_enabled,
          profile_visibility: updated.profile_visibility || 'everyone',
        });
      },
    });
  };
}
