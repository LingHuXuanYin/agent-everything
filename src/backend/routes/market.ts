import type { FastifyInstance } from 'fastify';
import { getMarket } from '../market-service.js';

export async function marketRoutes(app: FastifyInstance) {
  app.get('/market', async (_request, reply) => {
    reply.header('cache-control', 'public, max-age=60');
    return getMarket();
  });
}
