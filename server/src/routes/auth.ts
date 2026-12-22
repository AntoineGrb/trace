import { loginBodySchema, type AuthResponse } from '@trace/shared';
import type { FastifyInstance } from 'fastify';
import { clearAuthCookie, isPasswordValid, setAuthCookie } from '../auth.js';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/auth/login',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '1 minute',
          errorResponseBuilder: () => ({
            statusCode: 429,
            error: 'Trop d’essais. Réessaie dans une minute.',
          }),
        },
      },
    },
    async (request, reply) => {
      const body = loginBodySchema.safeParse(request.body);
      if (!body.success || !isPasswordValid(body.data.password)) {
        return reply.code(401).send({ error: 'Mot de passe incorrect.' });
      }
      setAuthCookie(reply);
      return { ok: true } satisfies AuthResponse;
    },
  );

  app.post('/api/auth/logout', async (_request, reply) => {
    clearAuthCookie(reply);
    return { ok: true } satisfies AuthResponse;
  });

  // Atteinte seulement si le cookie est valide (voir registerAuthGuard).
  app.get('/api/auth/me', async () => ({ ok: true }) satisfies AuthResponse);
}
