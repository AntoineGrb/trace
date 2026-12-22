import {
  updateSessionBodySchema,
  type EndSessionResponse,
  type SessionDetail,
  type StartSessionResponse,
} from '@trace/shared';
import { count, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { db } from '../db/client.js';
import { findActiveSession, listCaptures, sessionNumber, toBookRef } from '../db/queries.js';
import { books, captures, readingSessions } from '../db/schema.js';
import { HttpError, notFound, parseBody, parseId } from '../http.js';
import { conflictBody, getBookOr404 } from './books.js';

export function getSessionOr404(id: number) {
  const session = db.select().from(readingSessions).where(eq(readingSessions.id, id)).get();
  if (!session) throw notFound('Session');
  return session;
}

export async function sessionRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/sessions/active', async () => ({ session: findActiveSession() }));

  // Une seule session active à la fois, tous livres confondus.
  app.post('/api/books/:id/sessions', async (request, reply) => {
    const book = getBookOr404(parseId(request.params));
    const active = findActiveSession();
    if (active) {
      if (active.book.id === book.id) return { sessionId: active.id } satisfies StartSessionResponse;
      return reply.code(409).send(conflictBody(active));
    }
    const session = db.insert(readingSessions).values({ bookId: book.id }).returning().get();
    return reply.code(201).send({ sessionId: session.id } satisfies StartSessionResponse);
  });

  app.get('/api/sessions/:id', async (request): Promise<SessionDetail> => {
    const session = getSessionOr404(parseId(request.params));
    const book = db.select().from(books).where(eq(books.id, session.bookId)).get();
    if (!book) throw notFound('Livre');
    return {
      id: session.id,
      number: sessionNumber(book.id, session.id),
      status: session.status,
      startedAt: session.startedAt.getTime(),
      endedAt: session.endedAt?.getTime() ?? null,
      comment: session.comment,
      consolidationStep: session.consolidationStep,
      error: session.error,
      book: toBookRef(book),
      captures: listCaptures(session.id),
      serverNow: Date.now(),
    };
  });

  // Commentaire de fin de session (écran 5).
  app.patch('/api/sessions/:id', async (request) => {
    const session = getSessionOr404(parseId(request.params));
    const { comment } = parseBody(updateSessionBodySchema, request.body);
    db.update(readingSessions).set({ comment }).where(eq(readingSessions.id, session.id)).run();
    return { ok: true };
  });

  // Fin de session : `active` → `consolidating` (le worker prend la suite),
  // ou suppression pure et simple si aucune page n'a été envoyée.
  app.post('/api/sessions/:id/end', async (request): Promise<EndSessionResponse> => {
    const session = getSessionOr404(parseId(request.params));
    if (session.status !== 'active') throw new HttpError(409, 'Cette session est déjà terminée.');

    const capturesCount =
      db.select({ value: count() }).from(captures).where(eq(captures.sessionId, session.id)).get()?.value ?? 0;
    if (capturesCount === 0) {
      db.delete(readingSessions).where(eq(readingSessions.id, session.id)).run();
      return { deleted: true };
    }

    db.update(readingSessions)
      .set({ status: 'consolidating', consolidationStep: 'notes', endedAt: new Date(), error: null })
      .where(eq(readingSessions.id, session.id))
      .run();
    return { deleted: false };
  });
}
