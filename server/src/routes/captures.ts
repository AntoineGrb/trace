import { existsSync, writeFileSync } from 'node:fs';
import { textCaptureBodySchema, type CaptureDto } from '@trace/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { db } from '../db/client.js';
import { getCaptureDto } from '../db/queries.js';
import { captures, passages, readingSessions } from '../db/schema.js';
import { HttpError, notFound, parseBody, parseId } from '../http.js';
import { readPhoto, removeUpload, uploadFileName, uploadFilePath } from '../services/uploads.js';
import { getSessionOr404 } from './sessions.js';

type Session = typeof readingSessions.$inferSelect;

function assertActive(session: Session): void {
  if (session.status !== 'active') throw new HttpError(409, 'Cette session est terminée : on ne peut plus y ajouter de page.');
}

/**
 * « Relancer l'IA » et « Reprendre » restent possibles après la fin de session,
 * tant que le regroupement en notes n'a pas commencé (étape `notes`). Le worker
 * de consolidation attend qu'aucune capture ne soit en `uploaded`/`processing`.
 */
function assertRetryable(session: Session): void {
  const ok = session.status === 'active' || (session.status === 'consolidating' && session.consolidationStep === 'notes');
  if (!ok) throw new HttpError(409, 'Les notes de cette session sont déjà en cours de rédaction.');
}

function getCaptureOr404(id: number) {
  const capture = db.select().from(captures).where(eq(captures.id, id)).get();
  if (!capture) throw notFound('Page');
  return capture;
}

function nextPosition(tx: Pick<typeof db, 'select'>, sessionId: number): number {
  const row = tx
    .select({ max: sql<number | null>`max(${captures.position})` })
    .from(captures)
    .where(eq(captures.sessionId, sessionId))
    .get();
  return (row?.max ?? 0) + 1;
}

function dtoOrThrow(captureId: number): CaptureDto {
  const dto = getCaptureDto(captureId);
  if (!dto) throw notFound('Page');
  return dto;
}

export async function captureRoutes(app: FastifyInstance): Promise<void> {
  // Photo d'une page : enregistrée en `uploaded`, le worker l'extrait ensuite.
  app.post('/api/sessions/:id/captures', async (request, reply) => {
    const session = getSessionOr404(parseId(request.params));
    assertActive(session);
    const photo = await readPhoto(request);

    // Transaction synchrone (fichier compris) : le worker ne peut pas voir
    // la capture avant que son image soit écrite.
    const captureId = db.transaction((tx) => {
      const capture = tx
        .insert(captures)
        .values({ sessionId: session.id, position: nextPosition(tx, session.id), kind: 'photo', status: 'uploaded' })
        .returning({ id: captures.id })
        .get();
      const fileName = uploadFileName(capture.id, photo.mime);
      writeFileSync(uploadFilePath(fileName), photo.buffer);
      tx.update(captures).set({ imagePath: fileName }).where(eq(captures.id, capture.id)).run();
      return capture.id;
    });

    request.log.info({ captureId, sessionId: session.id, bytes: photo.buffer.length }, 'Photo reçue');
    return reply.code(201).send(dtoOrThrow(captureId));
  });

  // Passage tapé à la main : il devient directement un passage, sans IA.
  app.post('/api/sessions/:id/captures/text', async (request, reply) => {
    const session = getSessionOr404(parseId(request.params));
    assertActive(session);
    const body = parseBody(textCaptureBodySchema, request.body);

    const captureId = db.transaction((tx) => {
      const now = new Date();
      const capture = tx
        .insert(captures)
        .values({
          sessionId: session.id,
          position: nextPosition(tx, session.id),
          kind: 'text',
          status: 'done',
          createdAt: now,
          processedAt: now,
        })
        .returning({ id: captures.id })
        .get();
      tx.insert(passages)
        .values({ captureId: capture.id, bookId: session.bookId, position: 1, text: body.text, page: body.page, unclear: false })
        .run();
      return capture.id;
    });

    return reply.code(201).send(dtoOrThrow(captureId));
  });

  // « Relancer l'IA » : la même image repart dans la file.
  app.post('/api/captures/:id/retry', async (request) => {
    const capture = getCaptureOr404(parseId(request.params));
    assertRetryable(getSessionOr404(capture.sessionId));
    if (capture.status !== 'error') throw new HttpError(409, 'Cette page n’est pas en erreur.');
    if (!capture.imagePath || !existsSync(uploadFilePath(capture.imagePath))) {
      throw new HttpError(410, 'La photo n’est plus disponible : reprends la page.');
    }

    db.update(captures)
      .set({ status: 'uploaded', error: null, errorKind: null, aiRemark: null })
      .where(eq(captures.id, capture.id))
      .run();
    return dtoOrThrow(capture.id);
  });

  // « Reprendre » : nouvelle photo à la même position, anciens passages supprimés.
  app.post('/api/captures/:id/retake', async (request) => {
    const capture = getCaptureOr404(parseId(request.params));
    assertRetryable(getSessionOr404(capture.sessionId));
    if (capture.kind !== 'photo') throw new HttpError(409, 'Seule une photo peut être reprise.');
    if (capture.status === 'uploaded' || capture.status === 'processing') {
      throw new HttpError(409, 'L’IA est en train de lire cette page : attends la fin de la lecture.');
    }
    const photo = await readPhoto(request);
    const fileName = uploadFileName(capture.id, photo.mime);

    db.transaction((tx) => {
      tx.delete(passages).where(eq(passages.captureId, capture.id)).run();
      writeFileSync(uploadFilePath(fileName), photo.buffer);
      tx.update(captures)
        .set({
          imagePath: fileName,
          status: 'uploaded',
          error: null,
          errorKind: null,
          aiRemark: null,
          attempts: 0,
          promptVersion: null,
          createdAt: new Date(),
          processedAt: null,
        })
        .where(eq(captures.id, capture.id))
        .run();
    });
    // L'ancienne image peut avoir une autre extension (PNG → JPEG).
    if (capture.imagePath && capture.imagePath !== fileName) removeUpload(capture.imagePath);

    return dtoOrThrow(capture.id);
  });

  app.delete('/api/captures/:id', async (request, reply) => {
    const capture = getCaptureOr404(parseId(request.params));
    assertActive(getSessionOr404(capture.sessionId));
    db.delete(captures).where(eq(captures.id, capture.id)).run();
    removeUpload(capture.imagePath);
    return reply.code(204).send();
  });
}
