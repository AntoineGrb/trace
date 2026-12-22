import {
  updateSessionBodySchema,
  type EndSessionResponse,
  type SessionDetail,
  type SessionSummary,
  type StartSessionResponse,
} from '@trace/shared';
import { count, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { db, sqlite } from '../db/client.js';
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

type SummaryCounts = { pages_read: number; passages_count: number; pending: number; ignored: number };

/** Données de l'écran 5 : chiffres de la session, notes touchées, avancement de la consolidation. */
function buildSummary(session: ReturnType<typeof getSessionOr404>): SessionSummary {
  const book = db.select().from(books).where(eq(books.id, session.bookId)).get();
  if (!book) throw notFound('Livre');

  const counts = sqlite
    .prepare(
      `SELECT
         (SELECT count(*) FROM captures WHERE session_id = :id AND status = 'done') AS pages_read,
         (SELECT count(*) FROM passages p JOIN captures c ON c.id = p.capture_id
            WHERE c.session_id = :id AND c.status = 'done') AS passages_count,
         (SELECT count(*) FROM captures WHERE session_id = :id AND status IN ('uploaded', 'processing')) AS pending,
         (SELECT count(*) FROM captures WHERE session_id = :id AND status = 'error') AS ignored`,
    )
    .get({ id: session.id }) as SummaryCounts;

  // Notes créées par la session, ou ayant reçu un de ses passages, dans l'ordre de la session.
  const touched = sqlite
    .prepare(
      `SELECT n.id, n.title,
         (SELECT min(c.position * 100000 + p.position) FROM note_passages np
            JOIN passages p ON p.id = np.passage_id
            JOIN captures c ON c.id = p.capture_id
            WHERE np.note_id = n.id AND c.session_id = :id) AS first_seen
       FROM notes n
       WHERE n.book_id = :bookId AND (n.session_id = :id OR EXISTS (
         SELECT 1 FROM note_passages np
           JOIN passages p ON p.id = np.passage_id
           JOIN captures c ON c.id = p.capture_id
           WHERE np.note_id = n.id AND c.session_id = :id))
       ORDER BY first_seen IS NULL, first_seen, n.id`,
    )
    .all({ id: session.id, bookId: book.id }) as { id: number; title: string }[];

  const end = session.endedAt?.getTime() ?? Date.now();
  return {
    id: session.id,
    number: sessionNumber(book.id, session.id),
    status: session.status,
    consolidationStep: session.consolidationStep,
    error: session.error,
    book: toBookRef(book),
    durationMinutes: Math.max(1, Math.round((end - session.startedAt.getTime()) / 60_000)),
    pagesRead: counts.pages_read,
    passagesCount: counts.passages_count,
    pendingCaptures: counts.pending,
    ignoredCaptures: counts.ignored,
    notes: touched.map((note) => ({ id: note.id, title: note.title })),
    comment: session.comment,
  };
}

export async function sessionSummaryRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/sessions/:id/summary', async (request): Promise<SessionSummary> =>
    buildSummary(getSessionOr404(parseId(request.params))),
  );

  // Relance une consolidation en erreur : le worker reprend à l'étape enregistrée.
  app.post('/api/sessions/:id/retry', async (request): Promise<SessionSummary> => {
    const session = getSessionOr404(parseId(request.params));
    if (session.status !== 'consolidating' || !session.error) {
      throw new HttpError(409, 'Cette session n’est pas en erreur.');
    }
    db.update(readingSessions).set({ error: null }).where(eq(readingSessions.id, session.id)).run();
    return buildSummary(getSessionOr404(session.id));
  });
}
