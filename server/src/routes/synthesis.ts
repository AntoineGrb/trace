import type { KeyIdeasDto, SynthesisDto, SynthesisResponse } from '@trace/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { db } from '../db/client.js';
import { isBookUpdating } from '../db/queries.js';
import { bookKeyIdeas, bookSyntheses } from '../db/schema.js';
import { HttpError, parseId } from '../http.js';
import { requestSynthesis } from '../services/synthesis.js';
import { getBookOr404 } from './books.js';

function readSynthesis(bookId: number): SynthesisDto | null {
  const row = db.select().from(bookSyntheses).where(eq(bookSyntheses.bookId, bookId)).get();
  if (!row) return null;
  return {
    status: row.status,
    error: row.error,
    reason: row.reason,
    content:
      row.summary !== null
        ? { summary: row.summary, context: row.context, themes: row.themes ?? [], sources: row.sources ?? [] }
        : null,
    generatedAt: row.generatedAt?.getTime() ?? null,
  };
}

function readKeyIdeas(bookId: number): KeyIdeasDto | null {
  const row = db.select().from(bookKeyIdeas).where(eq(bookKeyIdeas.bookId, bookId)).get();
  if (!row) return null;
  return { ideas: row.ideas, notesCount: row.notesCount, generatedAt: row.generatedAt.getTime() };
}

export async function synthesisRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/books/:id/synthesis', async (request): Promise<SynthesisResponse> => {
    const book = getBookOr404(parseId(request.params));
    return {
      hasIsbn: book.isbn !== null,
      synthesis: readSynthesis(book.id),
      keyIdeas: readKeyIdeas(book.id),
      updating: isBookUpdating(book.id),
    };
  });

  // Génère ou régénère la synthèse du livre (il faut un ISBN).
  app.post('/api/books/:id/synthesis', async (request, reply) => {
    const book = getBookOr404(parseId(request.params));
    if (!book.isbn) throw new HttpError(409, 'Ajoute l’ISBN du livre pour obtenir sa synthèse.');
    requestSynthesis(book.id);
    return reply.code(202).send({
      hasIsbn: true,
      synthesis: readSynthesis(book.id),
      keyIdeas: readKeyIdeas(book.id),
      updating: isBookUpdating(book.id),
    } satisfies SynthesisResponse);
  });
}
