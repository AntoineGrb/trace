import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { groupPassages } from '../ai/grouping.js';
import { AiOutputError } from '../ai/structured.js';
import { synthesizeBook } from '../ai/synthesis.js';
import { db } from '../db/client.js';
import { formatPageRange, listBookNotes } from '../db/queries.js';
import { books, bookSyntheses, readingSessions } from '../db/schema.js';
import { applyGrouping, loadSessionPassages, StaleSessionError, validateGrouping } from '../services/consolidation.js';

const MESSAGES = {
  notes: {
    invalidOutput: 'L’IA a renvoyé un regroupement inexploitable. Relance-la.',
    technical: 'L’IA n’a pas pu rédiger les notes (erreur technique). Relance-la dans un instant.',
  },
  synthesis: {
    invalidOutput: 'L’IA a renvoyé une synthèse inexploitable. Relance-la.',
    technical: 'L’IA n’a pas pu mettre à jour la synthèse (erreur technique). Relance-la dans un instant.',
  },
};

type Session = typeof readingSessions.$inferSelect;
type Book = typeof books.$inferSelect;

function closeSession(sessionId: number): void {
  db.update(readingSessions)
    .set({ status: 'closed', consolidationStep: null, error: null })
    .where(eq(readingSessions.id, sessionId))
    .run();
}

/**
 * Consolidation, un job : la plus ancienne session `consolidating`, sans
 * erreur, dont toutes les pages ont été lues par l'IA (les pages en erreur
 * sont ignorées). Exécute l'étape enregistrée (`notes` puis `synthesis`).
 * Renvoie false s'il n'y avait rien à faire.
 */
export async function runNextConsolidation(log: FastifyBaseLogger): Promise<boolean> {
  const next = db
    .select({ session: readingSessions, book: books })
    .from(readingSessions)
    .innerJoin(books, eq(books.id, readingSessions.bookId))
    .where(
      and(
        eq(readingSessions.status, 'consolidating'),
        isNull(readingSessions.error),
        sql`NOT EXISTS (
          SELECT 1 FROM captures c
          WHERE c.session_id = ${readingSessions.id} AND c.status IN ('uploaded', 'processing')
        )`,
      ),
    )
    .orderBy(asc(readingSessions.endedAt), asc(readingSessions.id))
    .limit(1)
    .get();
  if (!next) return false;

  const { session, book } = next;
  const step = session.consolidationStep ?? 'notes';
  const jobLog = log.child({ job: 'consolidation', step, sessionId: session.id, bookId: book.id });
  const startedAt = Date.now();
  jobLog.info('Consolidation : début');

  try {
    if (step === 'notes') await runNotesStep(session, book, jobLog);
    else await runSynthesisStep(session, book, jobLog);
    jobLog.info({ durationMs: Date.now() - startedAt }, 'Consolidation : étape terminée');
  } catch (error) {
    if (error instanceof StaleSessionError) {
      // Une page a été reprise ou supprimée pendant l'appel : on recommencera.
      jobLog.info('Consolidation : session modifiée entre-temps, étape à refaire');
      return true;
    }
    const messages = MESSAGES[step];
    const message = error instanceof AiOutputError ? messages.invalidOutput : messages.technical;
    jobLog.error({ err: error, durationMs: Date.now() - startedAt }, 'Consolidation : échec');
    db.update(readingSessions)
      .set({ error: message })
      .where(and(eq(readingSessions.id, session.id), eq(readingSessions.status, 'consolidating')))
      .run();
  }
  return true;
}

/** Étape `notes` : regroupement des passages de la session en notes. */
async function runNotesStep(session: Session, book: Book, log: FastifyBaseLogger): Promise<void> {
  const sessionPassages = loadSessionPassages(session.id);

  // Aucune page lisible : rien à regrouper, la synthèse ne change pas.
  if (sessionPassages.length === 0) {
    closeSession(session.id);
    log.info('Consolidation : aucun passage, session close sans IA');
    return;
  }

  const bookNotes = listBookNotes(book.id);
  const snapshotIds = sessionPassages.map((passage) => passage.id);
  const bookNoteIds = new Set(bookNotes.map((note) => note.id));

  const { output, promptVersion, model } = await groupPassages({
    bookTitle: book.title,
    author: book.author,
    notes: bookNotes.map((note) => ({
      id: note.id,
      title: note.title,
      reformulation: note.reformulation,
      userEdited: note.userEdited,
      pages: formatPageRange(note.pageStart, note.pageEnd),
    })),
    passages: sessionPassages.map((passage) => ({
      id: passage.id,
      photo: passage.capturePosition,
      page: passage.page,
      unclear: passage.unclear,
      text: passage.text,
    })),
    validate: (data) => validateGrouping(data, snapshotIds, bookNoteIds),
  });

  const result = applyGrouping({ sessionId: session.id, bookId: book.id, snapshotIds, output, promptVersion });
  log.info({ model, passages: snapshotIds.length, ...result }, 'Consolidation : notes rédigées');
}

/** Étape `synthesis` : synthèse du livre régénérée en entier à partir de toutes ses notes. */
async function runSynthesisStep(session: Session, book: Book, log: FastifyBaseLogger): Promise<void> {
  const bookNotes = listBookNotes(book.id);

  if (bookNotes.length === 0) {
    // Toutes les notes ont été supprimées : plus de synthèse.
    db.transaction((tx) => {
      tx.delete(bookSyntheses).where(eq(bookSyntheses.bookId, book.id)).run();
      tx.update(readingSessions)
        .set({ status: 'closed', consolidationStep: null, error: null })
        .where(eq(readingSessions.id, session.id))
        .run();
    });
    log.info('Consolidation : aucune note, synthèse supprimée');
    return;
  }

  const { output, promptVersion, model } = await synthesizeBook({
    bookTitle: book.title,
    author: book.author,
    notes: bookNotes.map((note) => ({
      title: note.title,
      reformulation: note.reformulation,
      pages: formatPageRange(note.pageStart, note.pageEnd),
      readerComment: note.comment,
    })),
  });

  const now = new Date();
  const values = {
    summary: output.summary,
    keyIdeas: output.keyIdeas,
    notesCount: bookNotes.length,
    generatedAt: now,
    promptVersion,
  };
  db.transaction((tx) => {
    // Le livre a pu être supprimé pendant l'appel (cascade) : rien à écrire.
    const stillThere = tx.select({ id: books.id }).from(books).where(eq(books.id, book.id)).get();
    if (!stillThere) return;
    tx.insert(bookSyntheses)
      .values({ bookId: book.id, ...values })
      .onConflictDoUpdate({ target: bookSyntheses.bookId, set: values })
      .run();
    tx.update(readingSessions)
      .set({ status: 'closed', consolidationStep: null, error: null })
      .where(and(eq(readingSessions.id, session.id), eq(readingSessions.status, 'consolidating')))
      .run();
  });
  log.info({ model, notes: bookNotes.length, keyIdeas: output.keyIdeas.length }, 'Consolidation : synthèse à jour');
}
