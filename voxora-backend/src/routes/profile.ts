import { FastifyPluginAsync } from 'fastify';
import { NumberService } from '../services/number.service.js';
import { AuthService } from '../services/auth.service.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { UpdateProfileBodySchema } from '../schemas/index.js';

export function createProfileRoutes(
  numberService: NumberService,
  authService: AuthService
): FastifyPluginAsync {
  const authenticate = createAuthMiddleware(authService);

  return async (fastify) => {
    // 1. GET /v1/profile/me
    fastify.get('/v1/profile/me', {
      preHandler: authenticate,
      handler: async (request, reply) => {
        const userNumber = request.userNumber!;
        const profile = await numberService.getProfile(userNumber);

        if (!profile) {
          return reply.status(404).send({
            error: 'Not Found',
            message: 'Profile not found',
          });
        }

        return reply.status(200).send({
          displayName: profile.displayName,
          about: profile.about,
          avatar: profile.avatar,
          updatedAt: profile.updatedAt.toISOString(),
        });
      },
    });

    // 2. PUT /v1/profile (Rate limited to 10 updates per hour per account)
    fastify.put('/v1/profile', {
      preHandler: authenticate,
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 hour',
          keyGenerator: (req) => (req as any).userNumber || req.ip,
        },
      },
      handler: async (request, reply) => {
        const parseResult = UpdateProfileBodySchema.safeParse(request.body);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            details: parseResult.error.flatten(),
          });
        }

        const { displayName, about, avatar } = parseResult.data;
        const userNumber = request.userNumber!;

        try {
          const updated = await numberService.updateProfile(userNumber, {
            displayName,
            about,
            avatar,
          });

          return reply.status(200).send({
            displayName: updated.displayName,
            about: updated.about,
            avatar: updated.avatar,
            updatedAt: updated.updatedAt.toISOString(),
          });
        } catch (err: any) {
          if (
            err.name === 'INVALID_DISPLAY_NAME' ||
            err.name === 'INVALID_ABOUT' ||
            err.name === 'INVALID_AVATAR'
          ) {
            return reply.status(400).send({
              error: 'Bad Request',
              code: err.name,
              message: err.message,
            });
          }

          request.log.error(err, 'Failed to update profile');
          return reply.status(500).send({
            error: 'Internal Server Error',
          });
        }
      },
    });
  };
}
