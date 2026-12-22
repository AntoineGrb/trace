import { updateSynthesisBodySchema, type SynthesisDto, type SynthesisResponse } from '@trace/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { db } from '../db/client.js';
import { isBookUpdating } from '../db/queries.js';
import { bookSyntheses } from '../db/schema.js';
import { HttpError, parseBody, parseId } from '../http.js';
import { getBookOr404 } from './books.js';

function readSynthesis(bookId: number): SynthesisDto | null {
  const row = db.select().from(bookSyntheses).where(eq(bookSyntheses.bookId, bookId)).get();
  if (!row) return null;
  return {
    summary: row.summary,
    keyIdeas: row.keyIdeas,
    notesCount: row.notesCount,
    generatedAt: row.generatedAt.getTime(),
  };
}

export async function synthesisRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/books/:id/synthesis', async (request): Promise<SynthesisResponse> => {
    const book = getBookOr404(parseId(request.params));
    return { synthesis: readSynthesis(book.id), updating: isBookUpdating(book.id) };
  });

  // Modification à la main. Elle sera écrasée à la fin de la session suivante
  // (la synthèse est régénérée en entier) : l'interface le signale.
  app.patch('/api/books/:id/synthesis', async (request): Promise<SynthesisResponse> => {
    const book = getBookOr404(parseId(request.params));
    const body = parseBody(updateSynthesisBodySchema, request.body);
    if (!readSynthesis(book.id)) throw new HttpError(404, 'Ce livre n’a pas encore de synthèse.');
    if (body.keyIdeas !== undefined && body.keyIdeas.length === 0) {
      throw new HttpError(400, 'Garde au moins une idée clé.');
    }

    if (Object.keys(body).length > 0) {
      db.update(bookSyntheses).set(body).where(eq(bookSyntheses.bookId, book.id)).run();
    }
    return { synthesis: readSynthesis(book.id), updating: isBookUpdating(book.id) };
  });
}
