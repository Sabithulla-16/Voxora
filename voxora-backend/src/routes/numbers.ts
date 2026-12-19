import { FastifyPluginAsync } from 'fastify';
import { AuthService } from '../services/auth.service.js';
import { IDatabase } from '../db/index.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { NumberLookupParamSchema } from '../schemas/index.js';

export function createNumberRoutes(
  authService: AuthService,
  db: IDatabase
): FastifyPluginAsync {
  const authenticate = createAuthMiddleware(authService);
  const dailyLookupTracker = new Map<string, { count: number; resetAt: number }>();
  const LOOKUP_DAILY_CAP_PER_ACCOUNT = 100;

  function checkLookupDailyCap(accountNumber: string): boolean {
    const now = Date.now();
    const entry = dailyLookupTracker.get(accountNumber);
    if (!entry || now > entry.resetAt) {
      dailyLookupTracker.set(accountNumber, {
        count: 1,
        resetAt: now + 24 * 60 * 60 * 1000,
      });
      return true;
    }
    if (entry.count >= LOOKUP_DAILY_CAP_PER_ACCOUNT) return false;
    entry.count++;
    return true;
  }

  return async (fastify) => {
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
        const exists = Boolean(record && record.status === 'taken' && record.discoverable !== false);

        if (!exists) {
          return reply.status(200).send({ exists: false });
        }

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

        return reply.status(200).send({ exists: true });
      },
    });
  };
}
