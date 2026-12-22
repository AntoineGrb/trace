import type { HealthResponse } from '@trace/shared';
import type { FastifyInstance } from 'fastify';
import { sqlite } from '../db/client.js';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/health', async () => {
    sqlite.prepare('SELECT 1').get();
    return { ok: true } satisfies HealthResponse;
  });
}
