import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { bookSyntheses } from '../db/schema.js';

/**
 * Met la synthèse du livre en file (`pending`) : à la création d'un livre avec
 * ISBN, quand l'ISBN change, ou à la demande. Sans effet si une génération est
 * déjà en file ou en cours.
 */
export function requestSynthesis(bookId: number): void {
  const current = db.select({ status: bookSyntheses.status }).from(bookSyntheses).where(eq(bookSyntheses.bookId, bookId)).get();
  if (current?.status === 'pending' || current?.status === 'processing') return;
  const values = { status: 'pending' as const, error: null, requestedAt: new Date() };
  db.insert(bookSyntheses)
    .values({ bookId, ...values })
    .onConflictDoUpdate({ target: bookSyntheses.bookId, set: values })
    .run();
}
