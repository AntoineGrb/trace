import { readFile } from 'node:fs/promises';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { extractPassages } from '../ai/extraction.js';
import { AiOutputError } from '../ai/structured.js';
import { db } from '../db/client.js';
import { books, captures, passages, readingSessions } from '../db/schema.js';
import { mimeOfFile, removeUpload, uploadFilePath } from '../services/uploads.js';

const MESSAGES = {
  missingImage: 'La photo est introuvable sur le serveur : reprends la page.',
  invalidOutput: 'L’IA a renvoyé une réponse inexploitable. Relance-la.',
  technical: 'L’IA n’a pas pu lire cette page (erreur technique). Relance-la dans un instant.',
  illegible: 'Aucun passage lisible sur cette photo.',
};

class MissingImageError extends Error {}

/**
 * Traitement 1, un job : la plus ancienne capture `uploaded` passe en
 * `processing`, puis en `done` (passages insérés, photo supprimée) ou en `error`.
 * Renvoie false s'il n'y avait rien à faire.
 */
export async function runNextExtraction(log: FastifyBaseLogger): Promise<boolean> {
  const next = db
    .select({ capture: captures, bookTitle: books.title, bookId: books.id })
    .from(captures)
    .innerJoin(readingSessions, eq(readingSessions.id, captures.sessionId))
    .innerJoin(books, eq(books.id, readingSessions.bookId))
    .where(eq(captures.status, 'uploaded'))
    .orderBy(asc(captures.createdAt), asc(captures.id))
    .limit(1)
    .get();
  if (!next) return false;

  const { capture, bookTitle, bookId } = next;
  const claimed = db
    .update(captures)
    .set({ status: 'processing', attempts: sql`${captures.attempts} + 1` })
    .where(and(eq(captures.id, capture.id), eq(captures.status, 'uploaded')))
    .run();
  if (claimed.changes === 0) return true;

  const jobLog = log.child({ job: 'extraction', captureId: capture.id });
  const startedAt = Date.now();
  jobLog.info({ attempt: capture.attempts + 1 }, 'Extraction : début');

  /** La capture a pu être supprimée ou reprise pendant l'appel à l'IA. */
  const stillOurs = () => {
    const current = db.select().from(captures).where(eq(captures.id, capture.id)).get();
    return current?.status === 'processing' && current.imagePath === capture.imagePath;
  };

  try {
    if (!capture.imagePath) throw new MissingImageError();
    const image = await readFile(uploadFilePath(capture.imagePath)).catch(() => {
      throw new MissingImageError();
    });

    const { output, promptVersion, model } = await extractPassages({
      image,
      mimeType: mimeOfFile(capture.imagePath),
      bookTitle,
    });
    if (!stillOurs()) {
      jobLog.info('Extraction : résultat ignoré (page supprimée ou reprise entre-temps)');
      return true;
    }

    const now = new Date();
    if (output.legibility === 'unreadable' || output.passages.length === 0) {
      // Carte « PEU LISIBLE » : l'image est gardée pour « Relancer l'IA ».
      db.update(captures)
        .set({
          status: 'error',
          errorKind: 'illegible',
          error: output.remark ?? MESSAGES.illegible,
          aiRemark: output.remark,
          promptVersion,
          processedAt: now,
        })
        .where(eq(captures.id, capture.id))
        .run();
      jobLog.info({ durationMs: Date.now() - startedAt, model, legibility: output.legibility }, 'Extraction : peu lisible');
      return true;
    }

    db.transaction((tx) => {
      tx.delete(passages).where(eq(passages.captureId, capture.id)).run();
      tx.insert(passages)
        .values(
          output.passages.map((passage, index) => ({
            captureId: capture.id,
            bookId,
            position: index + 1,
            text: passage.text.trim(),
            page: passage.page,
            unclear: passage.unclear,
            contextBefore: passage.contextBefore.trim() || null,
            contextAfter: passage.contextAfter.trim() || null,
          })),
        )
        .run();
      tx.update(captures)
        .set({
          status: 'done',
          imagePath: null,
          error: null,
          errorKind: null,
          aiRemark: output.remark,
          promptVersion,
          processedAt: now,
        })
        .where(eq(captures.id, capture.id))
        .run();
    });
    // Photo temporaire : supprimée dès que l'extraction réussit.
    removeUpload(capture.imagePath);

    jobLog.info(
      {
        durationMs: Date.now() - startedAt,
        model,
        passages: output.passages.length,
        legibility: output.legibility,
        highlight: output.highlightDetected,
      },
      'Extraction : terminée',
    );
  } catch (error) {
    const message =
      error instanceof MissingImageError
        ? MESSAGES.missingImage
        : error instanceof AiOutputError
          ? MESSAGES.invalidOutput
          : MESSAGES.technical;
    jobLog.error({ err: error, durationMs: Date.now() - startedAt }, 'Extraction : échec');

    db.update(captures)
      .set({ status: 'error', errorKind: 'technical', error: message, processedAt: new Date() })
      .where(and(eq(captures.id, capture.id), eq(captures.status, 'processing')))
      .run();
  }
  return true;
}
