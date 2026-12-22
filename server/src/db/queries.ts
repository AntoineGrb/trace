import type { ActiveSession, BookRef, CaptureDto } from '@trace/shared';
import { and, eq, lte, sql } from 'drizzle-orm';
import { db, sqlite } from './client.js';
import { books, readingSessions } from './schema.js';

// Lectures réutilisées par plusieurs routes. Les agrégats passent par du SQL
// direct (plus lisible que le constructeur de requêtes pour ce cas).

type BookRow = typeof books.$inferSelect;

export function toBookRef(book: BookRow): BookRef {
  return {
    id: book.id,
    title: book.title,
    author: book.author,
    year: book.year,
    hasCover: book.coverPath !== null,
  };
}

/** Numéro de la session : son rang parmi les sessions du livre (calculé, pas stocké). */
export function sessionNumber(bookId: number, sessionId: number): number {
  const row = db
    .select({ count: sql<number>`count(*)` })
    .from(readingSessions)
    .where(and(eq(readingSessions.bookId, bookId), lte(readingSessions.id, sessionId)))
    .get();
  return row?.count ?? 1;
}

/** La session active (une seule à la fois, tous livres confondus), ou null. */
export function findActiveSession(): ActiveSession | null {
  const row = db
    .select({ session: readingSessions, book: books })
    .from(readingSessions)
    .innerJoin(books, eq(books.id, readingSessions.bookId))
    .where(eq(readingSessions.status, 'active'))
    .orderBy(sql`${readingSessions.startedAt} desc`)
    .get();
  if (!row) return null;

  const { count } = sqlite
    .prepare('SELECT count(*) AS count FROM captures WHERE session_id = ?')
    .get(row.session.id) as { count: number };

  return {
    id: row.session.id,
    number: sessionNumber(row.book.id, row.session.id),
    startedAt: row.session.startedAt.getTime(),
    capturesCount: count,
    book: toBookRef(row.book),
  };
}

type CaptureRow = {
  id: number;
  position: number;
  kind: CaptureDto['kind'];
  status: CaptureDto['status'];
  error: string | null;
  error_kind: CaptureDto['errorKind'];
  ai_remark: string | null;
  image_path: string | null;
  created_at: number;
  processed_at: number | null;
  passages_count: number;
  excerpt: string | null;
  page: number | null;
  has_unclear: number;
};

const CAPTURES_SQL = `
  SELECT c.id, c.position, c.kind, c.status, c.error, c.error_kind, c.ai_remark, c.image_path,
         c.created_at, c.processed_at,
         (SELECT count(*) FROM passages p WHERE p.capture_id = c.id) AS passages_count,
         (SELECT p.text FROM passages p WHERE p.capture_id = c.id ORDER BY p.position LIMIT 1) AS excerpt,
         (SELECT p.page FROM passages p WHERE p.capture_id = c.id AND p.page IS NOT NULL
            ORDER BY p.position LIMIT 1) AS page,
         EXISTS (SELECT 1 FROM passages p WHERE p.capture_id = c.id AND p.unclear = 1) AS has_unclear
  FROM captures c`;

function toCaptureDto(row: CaptureRow): CaptureDto {
  return {
    id: row.id,
    position: row.position,
    kind: row.kind,
    status: row.status,
    error: row.error,
    errorKind: row.error_kind,
    aiRemark: row.ai_remark,
    hasImage: row.image_path !== null,
    createdAt: row.created_at,
    processedAt: row.processed_at,
    passagesCount: row.passages_count,
    excerpt: row.excerpt,
    page: row.page,
    partial: row.status === 'done' && (row.ai_remark !== null || row.has_unclear === 1),
  };
}

export function listCaptures(sessionId: number): CaptureDto[] {
  const rows = sqlite.prepare(`${CAPTURES_SQL} WHERE c.session_id = ? ORDER BY c.position`).all(sessionId);
  return (rows as CaptureRow[]).map(toCaptureDto);
}

export function getCaptureDto(captureId: number): CaptureDto | null {
  const row = sqlite.prepare(`${CAPTURES_SQL} WHERE c.id = ?`).get(captureId) as CaptureRow | undefined;
  return row ? toCaptureDto(row) : null;
}
