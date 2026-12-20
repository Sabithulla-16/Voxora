import { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { NumberService } from '../services/number.service.js';
import { AuthService } from '../services/auth.service.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { UpdateProfileBodySchema } from '../schemas/index.js';

const AVATAR_DIR = path.resolve(process.cwd(), 'data', 'avatars');
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const AvatarUploadSchema = z.object({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  base64: z.string().min(16).max(4 * 1024 * 1024),
});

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

    // 3. POST /v1/profile/avatar (Upload profile photo)
    fastify.post('/v1/profile/avatar', {
      preHandler: authenticate,
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '1 hour',
          keyGenerator: (req) => (req as any).userNumber || req.ip,
        },
      },
      handler: async (request, reply) => {
        const parsed = AvatarUploadSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            details: parsed.error.flatten(),
          });
        }

        const ext = ALLOWED_MIME[parsed.data.contentType];
        const cleanBase64 = parsed.data.base64.replace(/^data:image\/[a-z+]+;base64,/, '');
        const buffer = Buffer.from(cleanBase64, 'base64');

        if (buffer.length === 0 || buffer.length > MAX_AVATAR_BYTES) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: 'Avatar image must be between 1 byte and 2 MB.',
          });
        }

        await mkdir(AVATAR_DIR, { recursive: true });
        const fileName = `${randomUUID()}.${ext}`;
        await writeFile(path.join(AVATAR_DIR, fileName), buffer);

        const url = `/v1/profile/avatar/${fileName}`;
        return reply.status(201).send({
          kind: 'photo',
          value: url,
          url,
        });
      },
    });

    // 4. GET /v1/profile/avatar/:fileName (Serve uploaded profile photo)
    fastify.get<{ Params: { fileName: string } }>(
      '/v1/profile/avatar/:fileName',
      async (request, reply) => {
        const { fileName } = request.params;
        if (!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(fileName)) {
          return reply.status(400).send({ error: 'Bad Request' });
        }

        const ext = fileName.split('.').pop()!;
        try {
          const bytes = await readFile(path.join(AVATAR_DIR, fileName));
          reply.header('Content-Type', MIME_BY_EXT[ext] || 'application/octet-stream');
          reply.header('Cache-Control', 'public, max-age=86400');
          return reply.send(bytes);
        } catch {
          return reply.status(404).send({ error: 'Not Found' });
        }
      }
    );
  };
}
