import { FastifyRequest, FastifyReply } from 'fastify';
import { AuthService } from '../services/auth.service.js';

declare module 'fastify' {
  interface FastifyRequest {
    userNumber?: string;
  }
}

export function createAuthMiddleware(authService: AuthService) {
  return async function authenticate(request: FastifyRequest, reply: FastifyReply) {
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return reply.status(401).send({
        error: 'Unauthorized',
        message: 'Valid Bearer access token is required',
      });
    }

    const token = authHeader.substring(7);

    try {
      const payload = authService.verifyAccessToken(token);
      request.userNumber = payload.sub;
    } catch {
      return reply.status(401).send({
        error: 'Unauthorized',
        message: 'Access token is invalid or has expired',
      });
    }
  };
}
