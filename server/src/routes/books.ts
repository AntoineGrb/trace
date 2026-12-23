import { createReadStream, existsSync, rmSync } from 'node:fs';
import {
  createBookBodySchema,
  updateBookBodySchema,
  type BookDetail,
  type BookLookupResponse,
  type CreateBookResponse,
  type LibraryResponse,
  type SessionConflictBody,
} from '@trace/shared';
import { and, count, desc, eq, isNotNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { db } from '../db/client.js';
import { findActiveSession, isBookUpdating, toBookRef } from '../db/queries.js';
import { books, bookSyntheses, captures, notes, readingSessions } from '../db/schema.js';
import { HttpError, notFound, parseBody, parseId } from '../http.js';
import { coverFilePath, coverUrlFor, downloadCover } from '../services/covers.js';
import { lookupBooks } from '../services/openLibrary.js';
import { requestSynthesis } from '../services/synthesis.js';
import { removeUpload } from '../services/uploads.js';

export function getBookOr404(id: number) {
  const book = db.select().from(books).where(eq(books.id, id)).get();
  if (!book) throw notFound('Livre');
  return book;
}

/** Corps 409 quand une session est déjà ouverte sur un autre livre. */
export function conflictBody(active: NonNullable<ReturnType<typeof findActiveSession>>): SessionConflictBody {
  return {
    error: `Une session est ouverte sur « ${active.book.title} ».`,
    conflict: { sessionId: active.id, book: active.book },
  };
}

export async function bookRoutes(app: FastifyInstance): Promise<void> {
  // Bibliothèque (écran 1) : livres triés par dernière session, sinon par date de création.
  app.get('/api/books', async (): Promise<LibraryResponse> => {
    // Noms de tables écrits en toutes lettres : dans une requête sur une seule
    // table, Drizzle ne qualifie pas les colonnes (`id` serait celui de la sous-requête).
    const lastSessionAt = sql<number | null>`(
      SELECT max(s.started_at) FROM reading_sessions s WHERE s.book_id = "books"."id"
    )`;
    const notesCount = sql<number>`(SELECT count(*) FROM notes n WHERE n.book_id = "books"."id")`;

    const rows = db
      .select({ book: books, notesCount, lastSessionAt })
      .from(books)
      .orderBy(desc(sql`coalesce(${lastSessionAt}, ${books.createdAt})`), desc(books.id))
      .all();
    const total = db.select({ value: count() }).from(notes).get();

    return {
      books: rows.map((row) => ({ ...toBookRef(row.book), notesCount: row.notesCount, lastSessionAt: row.lastSessionAt })),
      totalNotes: total?.value ?? 0,
      activeSession: findActiveSession(),
    };
  });

  app.get('/api/books/lookup', async (request): Promise<BookLookupResponse> => {
    const q = (request.query as { q?: unknown }).q;
    const query = typeof q === 'string' ? q.trim().slice(0, 200) : '';
    if (query.length < 2) return { results: [], unavailable: false };
    return lookupBooks(query, request.log);
  });

  app.post('/api/books', async (request, reply) => {
    const body = parseBody(createBookBodySchema, request.body);

    if (body.startSession) {
      const active = findActiveSession();
      if (active) return reply.code(409).send(conflictBody(active));
    }

    const { book, sessionId } = db.transaction((tx) => {
      const created = tx
        .insert(books)
        .values({
          title: body.title,
          author: body.author,
          year: body.year,
          openLibraryId: body.openLibraryId,
          isbn: body.isbn,
          coverUrl: body.coverId ? coverUrlFor(body.coverId) : null,
        })
        .returning()
        .get();
      const session = body.startSession
        ? tx.insert(readingSessions).values({ bookId: created.id }).returning({ id: readingSessions.id }).get()
        : null;
      return { book: created, sessionId: session?.id ?? null };
    });

    // Synthèse du livre (recherches web) : seulement avec un ISBN, faite par le worker.
    if (book.isbn) requestSynthesis(book.id);
    // La couverture arrive en arrière-plan : la création ne l'attend pas.
    if (body.coverId) void downloadCover(book.id, body.coverId, request.log);

    return reply.code(201).send({ book: toBookRef(book), sessionId } satisfies CreateBookResponse);
  });

  app.get('/api/books/:id', async (request): Promise<BookDetail> => {
    const book = getBookOr404(parseId(request.params));
    const notesCount = db.select({ value: count() }).from(notes).where(eq(notes.bookId, book.id)).get()?.value ?? 0;
    const sessionsCount =
      db.select({ value: count() }).from(readingSessions).where(eq(readingSessions.bookId, book.id)).get()?.value ?? 0;
    const active = db
      .select({ id: readingSessions.id })
      .from(readingSessions)
      .where(and(eq(readingSessions.bookId, book.id), eq(readingSessions.status, 'active')))
      .get();
    return {
      ...toBookRef(book),
      isbn: book.isbn,
      notesCount,
      sessionsCount,
      activeSessionId: active?.id ?? null,
      updating: isBookUpdating(book.id),
    };
  });

  app.patch('/api/books/:id', async (request) => {
    const id = parseId(request.params);
    const body = parseBody(updateBookBodySchema, request.body);
    const before = getBookOr404(id);
    if (Object.keys(body).length > 0) db.update(books).set(body).where(eq(books.id, id)).run();
    // Nouvel ISBN : nouvelle synthèse. ISBN retiré : plus de synthèse.
    if (body.isbn !== undefined && body.isbn !== before.isbn) {
      if (body.isbn) requestSynthesis(id);
      else db.delete(bookSyntheses).where(eq(bookSyntheses.bookId, id)).run();
    }
    return toBookRef(getBookOr404(id));
  });

  // Supprime le livre et tout son contenu (cascade SQL), puis ses fichiers.
  app.delete('/api/books/:id', async (request, reply) => {
    const book = getBookOr404(parseId(request.params));
    const images = db
      .select({ imagePath: captures.imagePath })
      .from(captures)
      .innerJoin(readingSessions, eq(readingSessions.id, captures.sessionId))
      .where(and(eq(readingSessions.bookId, book.id), isNotNull(captures.imagePath)))
      .all();

    db.delete(books).where(eq(books.id, book.id)).run();

    for (const { imagePath } of images) removeUpload(imagePath);
    if (book.coverPath) rmSync(coverFilePath(book.coverPath), { force: true });
    return reply.code(204).send();
  });

  app.get('/api/books/:id/cover', async (request, reply) => {
    const book = getBookOr404(parseId(request.params));
    const file = book.coverPath ? coverFilePath(book.coverPath) : null;
    if (!file || !existsSync(file)) throw new HttpError(404, 'Pas de couverture.');
    return reply
      .type('image/jpeg')
      .header('cache-control', 'private, max-age=604800')
      .send(createReadStream(file));
  });
}
