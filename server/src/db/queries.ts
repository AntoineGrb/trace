import type { ActiveSession, BookRef, CaptureDto, NoteDto, PassageDto } from '@trace/shared';
import { and, eq, lte, sql } from 'drizzle-orm';
import { db, sqlite } from './client.js';
import { books, passages, readingSessions } from './schema.js';

// Lectures réutilisées par plusieurs routes. Les agrégats passent par du SQL
// direct (plus lisible que le constructeur de requêtes pour ce cas).

type BookRow = typeof books.$inferSelect;

/** Passage tel que renvoyé par l'API. */
export function toPassageDto(passage: typeof passages.$inferSelect): PassageDto {
  return {
    id: passage.id,
    text: passage.text,
    page: passage.page,
    unclear: passage.unclear,
    contextBefore: passage.contextBefore,
    contextAfter: passage.contextAfter,
  };
}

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

// --- Notes ---------------------------------------------------------------------

type NoteRow = {
  id: number;
  session_id: number | null;
  title: string;
  analysis: string | null;
  comment: string | null;
  user_edited: number;
  created_at: number;
  updated_at: number;
};

type NotePassageRow = {
  note_id: number;
  id: number;
  text: string;
  page: number | null;
  unclear: number;
  context_before: string | null;
  context_after: string | null;
};

/** « 21-22 », « 9 », ou null si aucune page n'est connue. */
export function formatPageRange(start: number | null, end: number | null): string | null {
  if (start === null || end === null) return null;
  return start === end ? String(start) : `${start}-${end}`;
}

/**
 * Notes d'un livre avec leurs passages, dans l'ordre des pages : plus petite
 * page des passages, puis date de création ; les notes sans page à la fin.
 */
export function listBookNotes(bookId: number): NoteDto[] {
  const noteRows = sqlite
    .prepare(
      `SELECT id, session_id, title, analysis, comment, user_edited, created_at, updated_at
       FROM notes WHERE book_id = ?`,
    )
    .all(bookId) as NoteRow[];
  if (noteRows.length === 0) return [];

  const passageRows = sqlite
    .prepare(
      `SELECT np.note_id, p.id, p.text, p.page, p.unclear, p.context_before, p.context_after
       FROM note_passages np
       JOIN notes n ON n.id = np.note_id
       JOIN passages p ON p.id = np.passage_id
       JOIN captures c ON c.id = p.capture_id
       WHERE n.book_id = ?
       ORDER BY p.page IS NULL, p.page, c.session_id, c.position, p.position`,
    )
    .all(bookId) as NotePassageRow[];

  const sessionIds = (
    sqlite.prepare('SELECT id FROM reading_sessions WHERE book_id = ? ORDER BY id').all(bookId) as { id: number }[]
  ).map((row) => row.id);
  const numberOf = new Map(sessionIds.map((id, index) => [id, index + 1]));

  const passagesByNote = new Map<number, PassageDto[]>();
  for (const row of passageRows) {
    const list = passagesByNote.get(row.note_id) ?? [];
    list.push({
      id: row.id,
      text: row.text,
      page: row.page,
      unclear: row.unclear === 1,
      contextBefore: row.context_before,
      contextAfter: row.context_after,
    });
    passagesByNote.set(row.note_id, list);
  }

  const notes = noteRows.map((row): NoteDto => {
    const notePassages = passagesByNote.get(row.id) ?? [];
    const pages = notePassages.map((p) => p.page).filter((page): page is number => page !== null);
    return {
      id: row.id,
      title: row.title,
      analysis: row.analysis,
      comment: row.comment,
      userEdited: row.user_edited === 1,
      sessionNumber: row.session_id === null ? null : (numberOf.get(row.session_id) ?? null),
      pageStart: pages.length > 0 ? Math.min(...pages) : null,
      pageEnd: pages.length > 0 ? Math.max(...pages) : null,
      passages: notePassages,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });

  return notes.sort(
    (a, b) =>
      (a.pageStart ?? Infinity) - (b.pageStart ?? Infinity) || a.createdAt - b.createdAt || a.id - b.id,
  );
}

/** Une session de ce livre est en cours de consolidation (notes, analyses ou points clés à venir). */
export function isBookUpdating(bookId: number): boolean {
  const row = sqlite
    .prepare("SELECT 1 FROM reading_sessions WHERE book_id = ? AND status = 'consolidating' LIMIT 1")
    .get(bookId);
  return row !== undefined;
}
