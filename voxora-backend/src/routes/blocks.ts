import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { BlockService } from '../services/block.service.js';
import { AuthService } from '../services/auth.service.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import { VoxNumberSchema } from '../protocol/index.js';

const BlockParamSchema = z.object({
  number: VoxNumberSchema,
});

export function createBlockRoutes(blockService: BlockService, authService: AuthService) {
  const requireAuth = createAuthMiddleware(authService);

  return async function blockRoutes(app: FastifyInstance) {
    /**
     * PUT /v1/blocks/:number
     * Blocks a target Voxora number.
     */
    app.put<{ Params: { number: string } }>(
      '/v1/blocks/:number',
      { preHandler: [requireAuth] },
      async (request, reply) => {
        const parseResult = BlockParamSchema.safeParse(request.params);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: parseResult.error.errors[0]?.message || 'Invalid target number',
          });
        }

        const blockerNumber = request.userNumber!;
        const targetNumber = parseResult.data.number;

        if (blockerNumber === targetNumber) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: 'Cannot block yourself',
          });
        }

        await blockService.block(blockerNumber, targetNumber);
        return reply.status(200).send({
          success: true,
          blocked: targetNumber,
        });
      }
    );

    /**
     * DELETE /v1/blocks/:number
     * Unblocks a target Voxora number.
     */
    app.delete<{ Params: { number: string } }>(
      '/v1/blocks/:number',
      { preHandler: [requireAuth] },
      async (request, reply) => {
        const parseResult = BlockParamSchema.safeParse(request.params);
        if (!parseResult.success) {
          return reply.status(400).send({
            error: 'Bad Request',
            message: parseResult.error.errors[0]?.message || 'Invalid target number',
          });
        }

        const blockerNumber = request.userNumber!;
        const targetNumber = parseResult.data.number;

        await blockService.unblock(blockerNumber, targetNumber);
        return reply.status(200).send({
          success: true,
          unblocked: targetNumber,
        });
      }
    );

    /**
     * GET /v1/blocks
     * Lists all numbers blocked by the authenticated user (for syncing on fresh install).
     */
    app.get(
      '/v1/blocks',
      { preHandler: [requireAuth] },
      async (request, reply) => {
        const blockerNumber = request.userNumber!;
        const blocks = await blockService.getBlockedNumbers(blockerNumber);

        return reply.status(200).send({
          blocks,
        });
      }
    );
  };
}
