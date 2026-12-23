import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { analyzeNotes } from '../ai/analysis.js';
import { groupPassages } from '../ai/grouping.js';
import { extractKeyIdeas } from '../ai/keyIdeas.js';
import { AiOutputError } from '../ai/structured.js';
import { db } from '../db/client.js';
import { formatPageRange, listBookNotes } from '../db/queries.js';
import { bookKeyIdeas, books, notes, readingSessions } from '../db/schema.js';
import { applyGrouping, loadSessionPassages, StaleSessionError, validateGrouping } from '../services/consolidation.js';

const MESSAGES = {
  notes: {
    invalidOutput: 'L’IA a renvoyé un regroupement inexploitable. Relance-la.',
    technical: 'L’IA n’a pas pu rédiger les notes (erreur technique). Relance-la dans un instant.',
  },
  analysis: {
    invalidOutput: 'L’IA a renvoyé des analyses inexploitables. Relance-la.',
    technical: 'L’IA n’a pas pu analyser les notes (erreur technique). Relance-la dans un instant.',
  },
  key_ideas: {
    invalidOutput: 'L’IA a renvoyé des points clés inexploitables. Relance-la.',
    technical: 'L’IA n’a pas pu mettre à jour les points clés (erreur technique). Relance-la dans un instant.',
  },
};

/** Notes analysées par appel : une session longue passe en plusieurs jobs. */
const ANALYSIS_BATCH_SIZE = 8;
/** Passages transmis aux points clés : tronqués au-delà. */
const KEY_IDEAS_PASSAGE_MAX = 400;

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
 * sont ignorées). Exécute l'étape enregistrée (`notes`, `analysis`, puis `key_ideas`).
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
    else if (step === 'analysis') await runAnalysisStep(session, book, jobLog);
    else await runKeyIdeasStep(session, book, jobLog);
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

  // Aucune page lisible : rien à regrouper, rien à analyser, les points clés ne changent pas.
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
      userEdited: note.userEdited,
      pages: formatPageRange(note.pageStart, note.pageEnd),
      passages: note.passages.slice(0, 3).map((passage) => truncate(passage.text, 200)),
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

/** Étape `analysis` : analyse des notes dont l'analyse est à faire, par lots. */
async function runAnalysisStep(session: Session, book: Book, log: FastifyBaseLogger): Promise<void> {
  const pending = listBookNotes(book.id).filter((note) => note.analysis === null && note.passages.length > 0);
  const batch = pending.slice(0, ANALYSIS_BATCH_SIZE);
  const isLastBatch = pending.length <= ANALYSIS_BATCH_SIZE;

  const advance = (tx: Pick<typeof db, 'update'>) =>
    tx
      .update(readingSessions)
      .set({ consolidationStep: 'key_ideas', error: null })
      .where(and(eq(readingSessions.id, session.id), eq(readingSessions.status, 'consolidating')))
      .run();

  if (batch.length === 0) {
    advance(db);
    log.info('Consolidation : aucune note à analyser');
    return;
  }

  const { analyses, promptVersion, model } = await analyzeNotes({
    bookTitle: book.title,
    author: book.author,
    notes: batch.map((note) => ({
      noteId: note.id,
      title: note.title,
      readerComment: note.comment,
      passages: note.passages.map((passage) => ({
        page: passage.page,
        text: passage.text,
        contextBefore: passage.contextBefore,
        contextAfter: passage.contextAfter,
      })),
    })),
  });

  db.transaction((tx) => {
    // Une note supprimée pendant l'appel n'est simplement pas mise à jour.
    for (const [noteId, analysis] of analyses) {
      tx.update(notes)
        .set({ analysis, analysisPromptVersion: promptVersion })
        .where(and(eq(notes.id, noteId), isNull(notes.analysis)))
        .run();
    }
    if (isLastBatch) advance(tx);
  });
  log.info({ model, analyzed: analyses.size, remaining: pending.length - batch.length }, 'Consolidation : notes analysées');
}

/** Étape `key_ideas` : points clés régénérés en entier à partir de toutes les notes du livre. */
async function runKeyIdeasStep(session: Session, book: Book, log: FastifyBaseLogger): Promise<void> {
  const bookNotes = listBookNotes(book.id);

  if (bookNotes.length === 0) {
    // Toutes les notes ont été supprimées : plus de points clés.
    db.transaction((tx) => {
      tx.delete(bookKeyIdeas).where(eq(bookKeyIdeas.bookId, book.id)).run();
      tx.update(readingSessions)
        .set({ status: 'closed', consolidationStep: null, error: null })
        .where(eq(readingSessions.id, session.id))
        .run();
    });
    log.info('Consolidation : aucune note, points clés supprimés');
    return;
  }

  const { ideas, promptVersion, model } = await extractKeyIdeas({
    bookTitle: book.title,
    author: book.author,
    notes: bookNotes.map((note) => ({
      title: note.title,
      pages: formatPageRange(note.pageStart, note.pageEnd),
      passages: note.passages.map((passage) => truncate(passage.text, KEY_IDEAS_PASSAGE_MAX)),
      readerComment: note.comment,
    })),
  });

  const values = { ideas, notesCount: bookNotes.length, generatedAt: new Date(), promptVersion };
  db.transaction((tx) => {
    // Le livre a pu être supprimé pendant l'appel (cascade) : rien à écrire.
    const stillThere = tx.select({ id: books.id }).from(books).where(eq(books.id, book.id)).get();
    if (!stillThere) return;
    tx.insert(bookKeyIdeas)
      .values({ bookId: book.id, ...values })
      .onConflictDoUpdate({ target: bookKeyIdeas.bookId, set: values })
      .run();
    tx.update(readingSessions)
      .set({ status: 'closed', consolidationStep: null, error: null })
      .where(and(eq(readingSessions.id, session.id), eq(readingSessions.status, 'consolidating')))
      .run();
  });
  log.info({ model, notes: bookNotes.length, keyIdeas: ideas.length }, 'Consolidation : points clés à jour');
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}
