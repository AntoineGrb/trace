import { and, eq, isNotNull, lt } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { db } from '../db/client.js';
import { captures } from '../db/schema.js';
import { removeUpload } from '../services/uploads.js';

const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Photos des captures en erreur depuis plus de 7 jours : supprimées.
 * Seul « Reprendre » reste alors possible (`image_path = null`).
 */
export function purgeOldErrorImages(log: FastifyBaseLogger): void {
  const limit = new Date(Date.now() - RETENTION_MS);
  const stale = db
    .select({ id: captures.id, imagePath: captures.imagePath })
    .from(captures)
    .where(and(eq(captures.status, 'error'), isNotNull(captures.imagePath), lt(captures.processedAt, limit)))
    .all();

  for (const capture of stale) {
    removeUpload(capture.imagePath);
    db.update(captures).set({ imagePath: null }).where(eq(captures.id, capture.id)).run();
  }
  if (stale.length > 0) log.info({ job: 'purge', count: stale.length }, 'Purge : photos en erreur supprimées');
}
