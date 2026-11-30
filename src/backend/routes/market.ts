import type { FastifyInstance } from 'fastify';
import { getMarket } from '../market-service.js';
import { readGpuSpecs } from '../gpu-specs.js';

export async function marketRoutes(app: FastifyInstance) {
  app.get('/market', async (_request, reply) => {
    reply.header('cache-control', 'public, max-age=60');
    return getMarket();
  });

  app.get('/gpu-specs', async (_request, reply) => {
    reply.header('cache-control', 'public, max-age=300');
    return (
      readGpuSpecs() ?? {
        meta: { version: '0', updatedAt: '', note: '暂无卡参数数据' },
        specs: {},
      }
    );
  });
}
