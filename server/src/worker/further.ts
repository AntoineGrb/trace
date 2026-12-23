import { and, asc, eq } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { generateFurther } from '../ai/further.js';
import { AiOutputError } from '../ai/structured.js';
import { db } from '../db/client.js';
import { listBookNotes } from '../db/queries.js';
import { bookFurther, bookKeyIdeas, books, bookSyntheses } from '../db/schema.js';

const MESSAGES = {
  invalidOutput: 'L’IA a renvoyé un contenu inexploitable. Réessaie.',
  technical: 'L’IA n’a pas pu rédiger ce contenu (erreur technique). Réessaie dans un instant.',
};

/**
 * « Plus loin », un job : la plus ancienne demande `pending` passe en
 * `processing`, puis `done` ou `error`. Renvoie false s'il n'y avait rien à faire.
 */
export async function runNextFurther(log: FastifyBaseLogger): Promise<boolean> {
  const next = db
    .select({ further: bookFurther, book: books })
    .from(bookFurther)
    .innerJoin(books, eq(books.id, bookFurther.bookId))
    .where(eq(bookFurther.status, 'pending'))
    .orderBy(asc(bookFurther.requestedAt), asc(bookFurther.bookId))
    .limit(1)
    .get();
  if (!next) return false;

  const { book } = next;
  const claimed = db
    .update(bookFurther)
    .set({ status: 'processing', error: null })
    .where(and(eq(bookFurther.bookId, book.id), eq(bookFurther.status, 'pending')))
    .run().changes;
  if (claimed === 0) return true;

  const jobLog = log.child({ job: 'further', bookId: book.id });
  const startedAt = Date.now();
  jobLog.info('Plus loin : début');

  try {
    const synthesis = db.select().from(bookSyntheses).where(eq(bookSyntheses.bookId, book.id)).get();
    const keyIdeas = db.select().from(bookKeyIdeas).where(eq(bookKeyIdeas.bookId, book.id)).get();
    const { output, promptVersion, model } = await generateFurther({
      bookTitle: book.title,
      author: book.author,
      year: book.year,
      synthesis:
        synthesis?.summary || keyIdeas
          ? { summary: synthesis?.summary ?? '', keyIdeas: keyIdeas?.ideas ?? [] }
          : null,
      noteTitles: listBookNotes(book.id).map((note) => note.title),
    });

    // Écrit seulement si la demande n'a pas été relancée ou le livre supprimé entre-temps.
    const written = db
      .update(bookFurther)
      .set({
        status: 'done',
        headline: output.context.headline,
        context: output.context.text,
        relatedConcepts: output.relatedConcepts,
        critiques: output.critiques,
        questions: output.questions,
        error: null,
        userEdited: false,
        generatedAt: new Date(),
        promptVersion,
      })
      .where(and(eq(bookFurther.bookId, book.id), eq(bookFurther.status, 'processing')))
      .run().changes;
    jobLog.info({ model, durationMs: Date.now() - startedAt, written: written > 0 }, 'Plus loin : terminé');
  } catch (error) {
    jobLog.error({ err: error, durationMs: Date.now() - startedAt }, 'Plus loin : échec');
    db.update(bookFurther)
      .set({ status: 'error', error: error instanceof AiOutputError ? MESSAGES.invalidOutput : MESSAGES.technical })
      .where(and(eq(bookFurther.bookId, book.id), eq(bookFurther.status, 'processing')))
      .run();
  }
  return true;
}
