import { updateFurtherBodySchema, type FurtherDto, type FurtherResponse } from '@trace/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { db } from '../db/client.js';
import { bookFurther } from '../db/schema.js';
import { HttpError, parseBody, parseId } from '../http.js';
import { getBookOr404 } from './books.js';

function readFurther(bookId: number): FurtherDto | null {
  const row = db.select().from(bookFurther).where(eq(bookFurther.bookId, bookId)).get();
  if (!row) return null;
  const hasContent = row.generatedAt !== null && row.context !== null;
  return {
    status: row.status,
    error: row.error,
    content: hasContent
      ? {
          headline: row.headline ?? '',
          context: row.context ?? '',
          relatedConcepts: row.relatedConcepts ?? [],
          critiques: row.critiques ?? [],
          questions: row.questions ?? [],
        }
      : null,
    userEdited: row.userEdited,
    generatedAt: row.generatedAt?.getTime() ?? null,
  };
}

const isRunning = (further: FurtherDto | null): boolean =>
  further?.status === 'pending' || further?.status === 'processing';

export async function furtherRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/books/:id/further', async (request): Promise<FurtherResponse> => {
    const book = getBookOr404(parseId(request.params));
    return { further: readFurther(book.id) };
  });

  // Génère ou régénère : la demande passe en file (`pending`). Le contenu
  // précédent reste en place jusqu'à ce que le nouveau soit prêt.
  app.post('/api/books/:id/further', async (request, reply) => {
    const book = getBookOr404(parseId(request.params));
    if (!isRunning(readFurther(book.id))) {
      const values = { status: 'pending' as const, error: null, requestedAt: new Date() };
      db.insert(bookFurther)
        .values({ bookId: book.id, ...values })
        .onConflictDoUpdate({ target: bookFurther.bookId, set: values })
        .run();
    }
    return reply.code(202).send({ further: readFurther(book.id) } satisfies FurtherResponse);
  });

  app.patch('/api/books/:id/further', async (request): Promise<FurtherResponse> => {
    const book = getBookOr404(parseId(request.params));
    const body = parseBody(updateFurtherBodySchema, request.body);
    const current = readFurther(book.id);
    if (!current?.content) throw new HttpError(404, 'Ce livre n’a pas encore de contenu « Plus loin ».');
    if (isRunning(current)) throw new HttpError(409, 'Une nouvelle version est en cours de rédaction : attends qu’elle soit prête.');

    if (Object.keys(body).length > 0) {
      db.update(bookFurther)
        .set({
          headline: body.headline,
          context: body.context,
          relatedConcepts: body.relatedConcepts,
          critiques: body.critiques,
          questions: body.questions,
          userEdited: true,
        })
        .where(eq(bookFurther.bookId, book.id))
        .run();
    }
    return { further: readFurther(book.id) };
  });
}
