import { existsSync } from 'node:fs';
import path from 'node:path';
import fastifyCookie from '@fastify/cookie';
import fastifyMultipart from '@fastify/multipart';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { MAX_UPLOAD_BYTES } from '@trace/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerAuthGuard } from './auth.js';
import { config } from './config.js';
import { authRoutes } from './routes/auth.js';
import { bookRoutes } from './routes/books.js';
import { captureRoutes } from './routes/captures.js';
import { furtherRoutes } from './routes/further.js';
import { healthRoutes } from './routes/health.js';
import { noteRoutes } from './routes/notes.js';
import { searchRoutes } from './routes/search.js';
import { sessionRoutes, sessionSummaryRoutes } from './routes/sessions.js';
import { synthesisRoutes } from './routes/synthesis.js';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: config.isProduction ? 'info' : 'debug' },
    // Derrière `tailscale serve` (et le réseau Docker) : l'IP vient de X-Forwarded-For.
    trustProxy: true,
  });

  await app.register(fastifyCookie, { secret: config.SESSION_SECRET });
  await app.register(fastifyRateLimit, { global: false });
  await app.register(fastifyMultipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5 } });
  registerAuthGuard(app);

  app.setErrorHandler((error, request, reply) => {
    // Les plugins (ex. rate-limit) peuvent lever un simple objet `{ statusCode, error }`.
    const details = error as { statusCode?: number; error?: unknown; message?: unknown };
    const statusCode = details.statusCode ?? 500;
    if (statusCode >= 500) {
      request.log.error(error);
      return reply.code(statusCode).send({ error: 'Erreur interne du serveur.' });
    }
    const message = typeof details.error === 'string' ? details.error : details.message;
    return reply.code(statusCode).send({ error: typeof message === 'string' ? message : 'Requête invalide.' });
  });

  await app.register(healthRoutes);
  await app.register(authRoutes);
  await app.register(bookRoutes);
  await app.register(sessionRoutes);
  await app.register(captureRoutes);
  await app.register(sessionSummaryRoutes);
  await app.register(noteRoutes);
  await app.register(synthesisRoutes);
  await app.register(furtherRoutes);
  await app.register(searchRoutes);

  // En production, Fastify sert aussi le front, avec un repli SPA sur index.html.
  const serveWeb = config.isProduction && existsSync(path.join(config.paths.webDist, 'index.html'));
  if (serveWeb) {
    await app.register(fastifyStatic, {
      root: config.paths.webDist,
      maxAge: 0,
      setHeaders(res, filePath) {
        // Les fichiers de Vite sont nommés par empreinte : cache permanent.
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.header('cache-control', 'public, max-age=31536000, immutable');
        }
      },
    });
  } else if (config.isProduction) {
    app.log.warn(`Front introuvable dans ${config.paths.webDist} : seule l'API est servie.`);
  }

  app.setNotFoundHandler((request, reply) => {
    const pathname = request.url.split('?', 1)[0] ?? '';
    if (serveWeb && request.method === 'GET' && !pathname.startsWith('/api/')) {
      return reply.header('cache-control', 'no-cache').sendFile('index.html');
    }
    return reply.code(404).send({ error: 'Introuvable.' });
  });

  return app;
}
