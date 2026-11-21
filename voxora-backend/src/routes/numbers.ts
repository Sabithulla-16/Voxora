import { FastifyPluginAsync } from 'fastify';
import { NumberService } from '../services/number.service.js';
import { AuthService } from '../services/auth.service.js';
import { IDatabase } from '../db/index.js';
import { config } from '../config.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import {
  SuggestNumbersQuerySchema,
  ReserveNumberBodySchema,
  ReleaseReservationBodySchema,
  NumberLookupParamSchema,
} from '../schemas/index.js';

export function createNumberRoutes(
  numberService: NumberService,
  authService: AuthService,
  db: IDatabase
): FastifyPluginAsync {
  const authenticate = createAuthMiddleware(authService);

  // In-memory daily reserve rate tracking per IP
  const dailyIpTracker = new Map<string, { count: number; resetAt: number }>();
  // In-memory daily lookup rate tracking per account
  const dailyLookupTracker = new Map<string, { count: number; resetAt: number }>();
  const LOOKUP_DAILY_CAP_PER_ACCOUNT = 100;

  function checkDailyCap(ip: string): boolean {
    const now = Date.now();
    const entry = dailyIpTracker.get(ip);
    if (!entry || now > entry.resetAt) {
      dailyIpTracker.set(ip, { count: 1, resetAt: now + 24 * 60 * 60 * 1000 });
      return true;
    }
    if (entry.count >= config.RESERVE_DAILY_CAP_PER_IP) {
      return false;
    }
    entry.count++;
    return true;
  }

  function checkLookupDailyCap(accountNumber: string): boolean {
    const now = Date.now();
    const entry = dailyLookupTracker.get(accountNumber);
    if (!entry || now > entry.resetAt) {
      dailyLookupTracker.set(accountNumber, { count: 1, resetAt: now + 24 * 60 * 60 * 1000 });
      return true;
    }
    if (entry.count >= LOOKUP_DAILY_CAP_PER_ACCOUNT) {
      return false;
    }
    entry.count++;
    return true;
  }

  return async (fastify) => {
    // 1. Suggest random numbers (GET /v1/numbers/suggest?count=6)
    fastify.get('/v1/numbers/suggest', {
      config: {
        rateLimit: {
          max: 60,
          timeWindow: '1 minute',
        },
      },
      handler: async (request, reply) => {
        const parseResult = SuggestNumbersQuerySchema.safeParse(request.query);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            details: parseResult.error.flatten(),
          });
        }

        const { count } = parseResult.data;
        const result = await numberService.suggestNumbers(count, request.ip);

        return reply.status(200).send(result);
      },
    });

    // Alias for backward compatibility: GET /v1/numbers/available
    fastify.get('/v1/numbers/available', {
      config: {
        rateLimit: {
          max: 60,
          timeWindow: '1 minute',
        },
      },
      handler: async (request, reply) => {
        const parseResult = SuggestNumbersQuerySchema.safeParse(request.query);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            details: parseResult.error.flatten(),
          });
        }

        const { count } = parseResult.data;
        const result = await numberService.suggestNumbers(count, request.ip);

        return reply.status(200).send(result);
      },
    });

    // 2. Reserve user-typed number (POST /v1/numbers/reserve)
    fastify.post('/v1/numbers/reserve', {
      config: {
        rateLimit: {
          max: config.RESERVE_RATE_LIMIT_PER_MINUTE,
          timeWindow: '1 minute',
        },
      },
      handler: async (request, reply) => {
        // Enforce daily reservation cap per IP
        const clientIp = request.ip || '127.0.0.1';
        if (!checkDailyCap(clientIp)) {
          return reply.status(429).send({
            error: 'Too Many Requests',
            code: 'DAILY_RESERVE_CAP_EXCEEDED',
            message: 'Daily reservation attempt limit reached for this IP. Please try again tomorrow.',
          });
        }

        const parseResult = ReserveNumberBodySchema.safeParse(request.body);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            code: 'INVALID_FORMAT',
            details: parseResult.error.flatten(),
          });
        }

        const { number } = parseResult.data;

        try {
          const result = await numberService.reserve(number, clientIp);
          return reply.status(200).send(result);
        } catch (err: any) {
          if (err.name === 'INVALID_FORMAT') {
            return reply.status(400).send({
              error: 'Bad Request',
              code: 'INVALID_FORMAT',
              message: err.message,
            });
          }

          if (err.name === 'ACTIVE_RESERVATION_CAP_EXCEEDED') {
            return reply.status(429).send({
              error: 'Too Many Requests',
              code: 'ACTIVE_RESERVATION_CAP_EXCEEDED',
              message: err.message,
            });
          }

          if (err.name === 'NUMBER_UNAVAILABLE' || err.name === 'NUMBER_TAKEN') {
            // Privacy rule: Never reveal whether an unavailable number is taken, retired or reserved.
            return reply.status(409).send({
              error: 'Conflict',
              code: 'NUMBER_UNAVAILABLE',
              message: "That number isn't available",
            });
          }

          request.log.error('Unexpected error during number reservation');
          return reply.status(500).send({
            error: 'Internal Server Error',
          });
        }
      },
    });

    // 3. Release reservation (DELETE /v1/numbers/reservation)
    fastify.delete('/v1/numbers/reservation', {
      config: {
        rateLimit: {
          max: 60,
          timeWindow: '1 minute',
        },
      },
      handler: async (request, reply) => {
        const parseResult = ReleaseReservationBodySchema.safeParse(request.body);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            details: parseResult.error.flatten(),
          });
        }

        const { number, reservationToken } = parseResult.data;
        await numberService.releaseReservation(number, reservationToken);

        return reply.status(200).send({ ok: true });
      },
    });

    // 4. Lookup number (Auth required, rate limited per account/IP)
    fastify.get('/v1/numbers/:number', {
      preHandler: authenticate,
      config: {
        rateLimit: {
          max: 30,
          timeWindow: '1 minute',
        },
      },
      handler: async (request, reply) => {
        const callerNumber = request.userNumber!;
        if (!checkLookupDailyCap(callerNumber)) {
          return reply.status(429).send({
            error: 'Too Many Requests',
            code: 'DAILY_LOOKUP_CAP_EXCEEDED',
            message: 'Daily lookup limit reached for this account. Please try again tomorrow.',
          });
        }

        const parseResult = NumberLookupParamSchema.safeParse(request.params);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            details: parseResult.error.flatten(),
          });
        }

        const { number } = parseResult.data;
        const record = await db.getNumber(number);

        // A number exists on Voxora if it has status === 'taken' (registered account) and is discoverable
        const exists = Boolean(record && record.status === 'taken' && record.discoverable !== false);

        if (!exists) {
          return reply.status(200).send({
            exists: false,
          });
        }

        // Target exists and is discoverable. Check if profile should be returned.
        // Conditions: target's profile_visibility === 'everyone' AND neither side has blocked the other.
        const targetPrivacy = await db.getPrivacySettings(record!.number);
        const isProfileVisible = (targetPrivacy?.profile_visibility ?? 'everyone') === 'everyone';
        const isBlocked = await db.isBlockedBidirectional(callerNumber, record!.number);

        if (isProfileVisible && !isBlocked) {
          const profile = await db.getProfile(record!.number);
          if (profile) {
            return reply.status(200).send({
              exists: true,
              profile: {
                displayName: profile.displayName,
                about: profile.about,
                avatar: profile.avatar,
              },
            });
          }
        }

        return reply.status(200).send({
          exists: true,
        });
      },
    });
  };
}
