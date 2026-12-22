import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { config } from './config.js';

export const AUTH_COOKIE = 'trace_auth';
const AUTH_COOKIE_VALUE = 'ok';
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/** Routes /api accessibles sans cookie. */
const PUBLIC_ROUTES = new Set(['/api/health', '/api/auth/login', '/api/auth/logout']);

/** Comparaison en temps constant : on compare des empreintes de même longueur. */
export function isPasswordValid(candidate: string): boolean {
  const expected = createHash('sha256').update(config.APP_PASSWORD).digest();
  const actual = createHash('sha256').update(candidate).digest();
  return timingSafeEqual(expected, actual);
}

export function setAuthCookie(reply: FastifyReply): void {
  reply.setCookie(AUTH_COOKIE, AUTH_COOKIE_VALUE, {
    signed: true,
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'strict',
    path: '/',
    maxAge: ONE_YEAR_SECONDS,
  });
}

export function clearAuthCookie(reply: FastifyReply): void {
  reply.clearCookie(AUTH_COOKIE, { path: '/' });
}

function isAuthenticated(request: FastifyRequest): boolean {
  const raw = request.cookies[AUTH_COOKIE];
  if (!raw) return false;
  const result = request.unsignCookie(raw);
  return result.valid && result.value === AUTH_COOKIE_VALUE;
}

/** Protège toutes les routes /api sauf celles de PUBLIC_ROUTES. */
export function registerAuthGuard(app: FastifyInstance): void {
  app.addHook('onRequest', async (request, reply) => {
    const pathname = request.url.split('?', 1)[0] ?? '';
    if (!pathname.startsWith('/api/') || PUBLIC_ROUTES.has(pathname)) return;
    if (!isAuthenticated(request)) {
      return reply.code(401).send({ error: 'Connexion requise.' });
    }
  });
}
