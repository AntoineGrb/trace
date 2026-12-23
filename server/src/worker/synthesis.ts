import { and, asc, eq } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { AiOutputError } from '../ai/structured.js';
import { synthesizeBook } from '../ai/synthesis.js';
import { db } from '../db/client.js';
import { books, bookSyntheses } from '../db/schema.js';

const MESSAGES = {
  noIsbn: 'Ce livre n’a plus d’ISBN : pas de synthèse.',
  invalidOutput: 'L’IA a renvoyé une synthèse inexploitable. Réessaie.',
  technical: 'L’IA n’a pas pu rédiger la synthèse (erreur technique). Réessaie dans un instant.',
};

/**
 * Synthèse du livre, un job : la plus ancienne demande `pending` passe en
 * `processing`, puis `done`, `insufficient` ou `error`. Le contenu précédent
 * reste en place jusqu'au résultat. Renvoie false s'il n'y avait rien à faire.
 */
export async function runNextSynthesis(log: FastifyBaseLogger): Promise<boolean> {
  const next = db
    .select({ book: books })
    .from(bookSyntheses)
    .innerJoin(books, eq(books.id, bookSyntheses.bookId))
    .where(eq(bookSyntheses.status, 'pending'))
    .orderBy(asc(bookSyntheses.requestedAt), asc(bookSyntheses.bookId))
    .limit(1)
    .get();
  if (!next) return false;

  const { book } = next;
  const claimed = db
    .update(bookSyntheses)
    .set({ status: 'processing', error: null })
    .where(and(eq(bookSyntheses.bookId, book.id), eq(bookSyntheses.status, 'pending')))
    .run().changes;
  if (claimed === 0) return true;

  const jobLog = log.child({ job: 'synthesis', bookId: book.id });
  const startedAt = Date.now();
  jobLog.info('Synthèse : début');

  /** Écrit seulement si la demande n'a pas été relancée ou le livre supprimé entre-temps. */
  const write = (values: Partial<typeof bookSyntheses.$inferInsert>) =>
    db
      .update(bookSyntheses)
      .set(values)
      .where(and(eq(bookSyntheses.bookId, book.id), eq(bookSyntheses.status, 'processing')))
      .run().changes > 0;

  try {
    if (!book.isbn) {
      write({ status: 'error', error: MESSAGES.noIsbn });
      return true;
    }
    const { result, promptVersion, model } = await synthesizeBook({
      bookTitle: book.title,
      author: book.author,
      year: book.year,
      isbn: book.isbn,
    });

    // `insufficient` remplace aussi un contenu précédent : il n'était pas fiable.
    const written =
      result.status === 'done'
        ? write({
            status: 'done',
            summary: result.summary,
            context: result.context,
            themes: result.themes,
            sources: result.sources,
            reason: null,
            error: null,
            generatedAt: new Date(),
            promptVersion,
          })
        : write({
            status: 'insufficient',
            summary: null,
            context: null,
            themes: null,
            sources: null,
            reason: result.reason,
            error: null,
            generatedAt: new Date(),
            promptVersion,
          });
    jobLog.info(
      {
        model,
        durationMs: Date.now() - startedAt,
        status: result.status,
        sources: result.status === 'done' ? result.sources.length : 0,
        written,
      },
      'Synthèse : terminée',
    );
  } catch (error) {
    jobLog.error({ err: error, durationMs: Date.now() - startedAt }, 'Synthèse : échec');
    write({ status: 'error', error: error instanceof AiOutputError ? MESSAGES.invalidOutput : MESSAGES.technical });
  }
  return true;
}
