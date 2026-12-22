import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { config } from '../config.js';
import { db } from '../db/client.js';
import { books } from '../db/schema.js';

const TIMEOUT_MS = 8_000;

export const coverUrlFor = (coverId: number): string => `https://covers.openlibrary.org/b/id/${coverId}-M.jpg`;

export const coverFilePath = (fileName: string): string => path.join(config.paths.covers, fileName);

/**
 * Télécharge la couverture Open Library dans DATA_DIR/covers/<bookId>.jpg, puis
 * l'enregistre sur le livre. Appelée sans attendre après la création : un échec
 * est seulement journalisé, le livre garde son placeholder.
 */
export async function downloadCover(bookId: number, coverId: number, log: FastifyBaseLogger): Promise<void> {
  try {
    // `default=false` : 404 au lieu d'une image vide quand la couverture n'existe pas.
    const response = await fetch(`${coverUrlFor(coverId)}?default=false`, {
      headers: { 'user-agent': config.OPENLIBRARY_USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (!response.headers.get('content-type')?.startsWith('image/')) throw new Error('Réponse sans image');

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 1_000) throw new Error('Image trop petite');

    const fileName = `${bookId}.jpg`;
    await writeFile(coverFilePath(fileName), buffer);
    const updated = db.update(books).set({ coverPath: fileName }).where(eq(books.id, bookId)).run();
    // Livre supprimé entre-temps : on ne laisse pas de fichier orphelin.
    if (updated.changes === 0) await rm(coverFilePath(fileName), { force: true });
  } catch (error) {
    log.warn({ err: error, bookId, coverId }, 'Couverture non téléchargée');
  }
}
