import { FastifyPluginAsync } from 'fastify';
import { NumberService } from '../services/number.service.js';
import { AuthService } from '../services/auth.service.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import {
  RegisterBodySchema,
  LoginBodySchema,
  RefreshTokenBodySchema,
  UpdatePasswordBodySchema,
} from '../schemas/index.js';

export function createAuthRoutes(
  numberService: NumberService,
  authService: AuthService
): FastifyPluginAsync {
  const authenticate = createAuthMiddleware(authService);

  return async (fastify) => {
    // 1. REGISTER
    fastify.post('/v1/auth/register', {
      config: {
        rateLimit: {
          max: 20,
          timeWindow: '1 minute',
        },
      },
      handler: async (request, reply) => {
        const parseResult = RegisterBodySchema.safeParse(request.body);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            details: parseResult.error.flatten(),
          });
        }

        const { number, password, reservationToken, device, displayName, about, avatar } = parseResult.data;

        try {
          const result = await numberService.register({
            number,
            password,
            reservationToken,
            device,
            displayName,
            about,
            avatar,
          });
          return reply.status(201).send(result);
        } catch (err: any) {
          if (err.name === 'WEAK_PASSWORD' || err.name === 'INVALID_DISPLAY_NAME' || err.name === 'INVALID_ABOUT' || err.name === 'INVALID_AVATAR') {
            return reply.status(400).send({
              error: 'Bad Request',
              code: err.name,
              message: err.message,
            });
          }
          if (err.name === 'NUMBER_UNAVAILABLE' || err.name === 'NUMBER_TAKEN') {
            return reply.status(409).send({
              error: 'Conflict',
              code: 'NUMBER_UNAVAILABLE',
              message: "That number isn't available",
            });
          }
          if (err.name === 'RESERVATION_EXPIRED') {
            return reply.status(400).send({
              error: 'Bad Request',
              code: 'RESERVATION_EXPIRED',
              message: 'Number reservation has expired or is invalid. Please select a number again.',
            });
          }
          if (err.name === 'INVALID_TOKEN') {
            return reply.status(400).send({
              error: 'Bad Request',
              code: 'INVALID_TOKEN',
              message: 'Invalid reservation token for this number',
            });
          }
          if (err.name === 'MISSING_RESERVATION_TOKEN') {
            return reply.status(400).send({
              error: 'Bad Request',
              code: 'MISSING_RESERVATION_TOKEN',
              message: 'Reservation token is required for registration',
            });
          }

          request.log.error(err, 'Registration failed unexpectedly');
          return reply.status(500).send({
            error: 'Internal Server Error',
          });
        }
      },
    });

    // 2. LOGIN
    fastify.post('/v1/auth/login', {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: '1 minute',
        },
      },
      handler: async (request, reply) => {
        const parseResult = LoginBodySchema.safeParse(request.body);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            details: parseResult.error.flatten(),
          });
        }

        const { number, password } = parseResult.data;
        const clientIp = request.ip || '127.0.0.1';

        try {
          const result = await numberService.login(number, password, clientIp);
          return reply.status(200).send(result);
        } catch (err: any) {
          if (err.name === 'ACCOUNT_LOCKED') {
            return reply.status(429).send({
              error: 'Too Many Requests',
              code: 'ACCOUNT_LOCKED',
              message: err.message,
              retryAfterSeconds: err.retryAfterSeconds,
            });
          }

          if (err.name === 'INVALID_CREDENTIALS') {
            return reply.status(401).send({
              error: 'Unauthorized',
              message: 'Invalid number or password',
            });
          }

          request.log.error(err);
          return reply.status(500).send({
            error: 'Internal Server Error',
          });
        }
      },
    });

    // 3. REFRESH
    fastify.post('/v1/auth/refresh', {
      config: {
        rateLimit: {
          max: 60,
          timeWindow: '1 minute',
        },
      },
      handler: async (request, reply) => {
        const parseResult = RefreshTokenBodySchema.safeParse(request.body);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            details: parseResult.error.flatten(),
          });
        }

        const { refreshToken } = parseResult.data;

        try {
          const result = await authService.rotateRefreshToken(refreshToken);
          return reply.status(200).send(result);
        } catch (err: any) {
          if (err.message === 'REUSE_DETECTED') {
            return reply.status(401).send({
              error: 'Unauthorized',
              message: 'Refresh token reuse detected. Token family revoked.',
            });
          }
          if (err.message === 'TOKEN_EXPIRED') {
            return reply.status(401).send({
              error: 'Unauthorized',
              message: 'Refresh token has expired',
            });
          }
          if (err.message === 'INVALID_TOKEN' || err.message === 'ROTATION_FAILED') {
            return reply.status(401).send({
              error: 'Unauthorized',
              message: 'Invalid refresh token',
            });
          }

          request.log.error(err);
          return reply.status(500).send({
            error: 'Internal Server Error',
          });
        }
      },
    });

    // 4. LOGOUT
    fastify.post('/v1/auth/logout', {
      handler: async (request, reply) => {
        let userNumber: string | undefined;
        const authHeader = request.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
          try {
            const payload = authService.verifyAccessToken(authHeader.substring(7));
            userNumber = payload.sub;
          } catch {
            // Token expired or invalid, still try logout with refreshToken if provided
          }
        }

        const body = (request.body || {}) as { refreshToken?: string; number?: string };
        const refreshToken = body.refreshToken;
        if (!userNumber && body.number) {
          userNumber = body.number;
        }

        if (userNumber) {
          await authService.logout(userNumber, refreshToken);
        } else if (refreshToken) {
          // If only refreshToken provided, resolve user from token hash
          const tokenHash = authService.hashRefreshToken(refreshToken);
          const tokenRow = await (authService as any).db.getRefreshToken(tokenHash);
          if (tokenRow) {
            await authService.logout(tokenRow.number, refreshToken);
          }
        }

        return reply.status(200).send({ ok: true });
      },
    });

    // 5. CHANGE PASSWORD
    fastify.put('/v1/auth/password', {
      preHandler: authenticate,
      handler: async (request, reply) => {
        const parseResult = UpdatePasswordBodySchema.safeParse(request.body);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            details: parseResult.error.flatten(),
          });
        }

        const { currentPassword, newPassword } = parseResult.data;
        const userNumber = request.userNumber!;

        try {
          await numberService.changePassword(userNumber, currentPassword, newPassword);
          return reply.status(200).send({ ok: true, message: 'Password updated successfully' });
        } catch (err: any) {
          if (err.name === 'INVALID_CREDENTIALS') {
            return reply.status(401).send({
              error: 'Unauthorized',
              message: 'Invalid current password',
            });
          }
          if (err.name === 'WEAK_PASSWORD') {
            return reply.status(400).send({
              error: 'Bad Request',
              code: 'WEAK_PASSWORD',
              message: err.message,
            });
          }

          request.log.error(err, 'Failed to update password');
          return reply.status(500).send({
            error: 'Internal Server Error',
          });
        }
      },
    });
  };
}
