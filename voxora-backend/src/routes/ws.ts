import { FastifyInstance } from 'fastify';
import { WebSocketHandler } from '../ws/handler.js';

export function createWebSocketRoutes(wsHandler: WebSocketHandler) {
  return async function wsRoutes(app: FastifyInstance) {
    app.get('/v1/ws', { websocket: true }, (socket, request) => {
      wsHandler.handleConnection(socket, request);
    });
  };
}
