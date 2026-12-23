import type { GroupingOutput } from '@trace/shared';
import { and, eq, inArray } from 'drizzle-orm';
import { db, sqlite } from '../db/client.js';
import { notePassages, notes, passages, readingSessions } from '../db/schema.js';

// Traitement 2 côté serveur : passages de la session, contrôle de la sortie de
// l'IA et application en une transaction. C'est le serveur qui recolle le texte
// des passages coupés, pour garantir le mot pour mot.

export type SessionPassage = {
  id: number;
  capturePosition: number;
  text: string;
  page: number | null;
  unclear: boolean;
  contextBefore: string | null;
  contextAfter: string | null;
};

/** La session a changé pendant l'appel à l'IA (page reprise, supprimée…) : à refaire. */
export class StaleSessionError extends Error {
  constructor() {
    super('La session a changé pendant le regroupement.');
    this.name = 'StaleSessionError';
  }
}

/** Passages des captures `done` de la session, dans l'ordre de la session. */
export function loadSessionPassages(sessionId: number): SessionPassage[] {
  const rows = sqlite
    .prepare(
      `SELECT p.id, c.position AS capture_position, p.text, p.page, p.unclear, p.context_before, p.context_after
       FROM passages p JOIN captures c ON c.id = p.capture_id
       WHERE c.session_id = ? AND c.status = 'done'
       ORDER BY c.position, p.position, p.id`,
    )
    .all(sessionId) as {
    id: number;
    capture_position: number;
    text: string;
    page: number | null;
    unclear: number;
    context_before: string | null;
    context_after: string | null;
  }[];
  return rows.map((row) => ({
    id: row.id,
    capturePosition: row.capture_position,
    text: row.text,
    page: row.page,
    unclear: row.unclear === 1,
    contextBefore: row.context_before,
    contextAfter: row.context_after,
  }));
}

/** Captures que l'IA n'a pas fini de lire : la consolidation les attend. */
export function countPendingCaptures(sessionId: number): number {
  const row = sqlite
    .prepare("SELECT count(*) AS count FROM captures WHERE session_id = ? AND status IN ('uploaded', 'processing')")
    .get(sessionId) as { count: number };
  return row.count;
}

/**
 * Contrôles métier de la sortie (en plus du schéma Zod). Renvoie la raison du
 * rejet, transmise au modèle lors de la relance, ou null si tout va bien.
 */
export function validateGrouping(
  output: GroupingOutput,
  sessionPassageIds: number[],
  bookNoteIds: Set<number>,
): string | null {
  const indexOf = new Map(sessionPassageIds.map((id, index) => [id, index]));
  const mergedInto = new Map<number, number>();

  for (const merge of output.merges) {
    const ids = [...new Set(merge.passageIds)];
    for (const id of ids) {
      if (!indexOf.has(id)) return `merges : le passage ${id} n'est pas un passage de cette session`;
      if (mergedInto.has(id)) return `merges : le passage ${id} figure dans deux fusions`;
    }
    if (ids.length < 2) return 'merges : une fusion doit réunir au moins deux passages différents';
    const sorted = ids.sort((a, b) => indexOf.get(a)! - indexOf.get(b)!);
    for (let i = 1; i < sorted.length; i++) {
      if (indexOf.get(sorted[i]!)! !== indexOf.get(sorted[i - 1]!)! + 1) {
        return `merges : les passages ${sorted.join(', ')} ne se suivent pas dans la session`;
      }
    }
    for (const id of sorted) mergedInto.set(id, sorted[0]!);
  }

  const covered = new Set<number>();
  for (const note of output.notes) {
    if (note.existingNoteId !== null && !bookNoteIds.has(note.existingNoteId)) {
      return `notes : la note ${note.existingNoteId} n'existe pas (utilise null pour une nouvelle note)`;
    }
    for (const id of note.passageIds) {
      if (!indexOf.has(id)) return `notes : le passage ${id} n'est pas un passage de cette session`;
      covered.add(mergedInto.get(id) ?? id);
    }
  }

  const missing = sessionPassageIds.filter((id) => !covered.has(mergedInto.get(id) ?? id));
  if (missing.length > 0) {
    return `chaque passage doit être rattaché à une note ; passages oubliés : ${missing.join(', ')}`;
  }
  return null;
}

/** Recolle deux morceaux de phrase : césure retirée sans espace, sinon une espace. */
function joinPieces(left: string, right: string): string {
  const a = left.trimEnd();
  const b = right.trimStart();
  if (/\p{L}-$/u.test(a)) return a.slice(0, -1) + b;
  return `${a} ${b}`;
}

/** Titre nettoyé : sans guillemets autour ni point final. */
function cleanTitle(title: string): string {
  return title
    .trim()
    .replace(/^[«"“'\s]+|[»"”'\s]+$/g, '')
    .replace(/\.$/, '')
    .trim();
}

/**
 * Applique le regroupement dans une transaction : fusions, rattachements,
 * notes créées ou retitrées (jamais un titre modifié à la main), analyses des
 * notes touchées effacées (l'étape `analysis` les rédige), puis la session
 * passe à l'étape `analysis`. Lève `StaleSessionError` si la session
 * a changé depuis l'appel à l'IA. Renvoie le nombre de notes créées et touchées.
 */
export function applyGrouping(input: {
  sessionId: number;
  bookId: number;
  snapshotIds: number[];
  output: GroupingOutput;
  promptVersion: string;
}): { created: number; touched: number; merged: number } {
  const { sessionId, bookId, output, promptVersion } = input;

  return db.transaction((tx) => {
    // 1. La session n'a pas bougé pendant l'appel à l'IA.
    const session = tx.select().from(readingSessions).where(eq(readingSessions.id, sessionId)).get();
    const current = loadSessionPassages(sessionId);
    const unchanged =
      session?.status === 'consolidating' &&
      session.consolidationStep === 'notes' &&
      countPendingCaptures(sessionId) === 0 &&
      current.length === input.snapshotIds.length &&
      current.every((passage, index) => passage.id === input.snapshotIds[index]);
    if (!unchanged) throw new StaleSessionError();

    const byId = new Map(current.map((passage) => [passage.id, passage]));
    const order = new Map(current.map((passage, index) => [passage.id, index]));

    // 2. Fusions : le premier morceau garde son id et sa page ; les suivants disparaissent.
    // Le contexte va du contexte avant du premier morceau au contexte après du dernier.
    const replacement = new Map<number, number>();
    let merged = 0;
    for (const merge of output.merges) {
      const ids = [...new Set(merge.passageIds)].sort((a, b) => order.get(a)! - order.get(b)!);
      const pieces = ids.map((id) => byId.get(id)!);
      const first = pieces[0]!;
      const text = pieces.slice(1).reduce((acc, piece) => joinPieces(acc, piece.text), first.text);
      tx.update(passages)
        .set({
          text,
          page: first.page ?? pieces.find((piece) => piece.page !== null)?.page ?? null,
          unclear: pieces.some((piece) => piece.unclear),
          contextBefore: first.contextBefore,
          contextAfter: pieces.at(-1)!.contextAfter,
        })
        .where(eq(passages.id, first.id))
        .run();
      const others = ids.slice(1);
      tx.delete(passages).where(inArray(passages.id, others)).run();
      for (const id of others) replacement.set(id, first.id);
      merged += others.length;
    }

    // 3. Notes : entrées regroupées par note existante (l'IA peut en citer une deux fois).
    type Entry = { existingNoteId: number | null; title: string; passageIds: Set<number> };
    const entries: Entry[] = [];
    const byExisting = new Map<number, Entry>();
    for (const note of output.notes) {
      const ids = note.passageIds.map((id) => replacement.get(id) ?? id);
      const existing = note.existingNoteId !== null ? byExisting.get(note.existingNoteId) : undefined;
      if (existing) {
        ids.forEach((id) => existing.passageIds.add(id));
        continue;
      }
      const entry: Entry = {
        existingNoteId: note.existingNoteId,
        title: cleanTitle(note.title) || note.title.trim(),
        passageIds: new Set(ids),
      };
      entries.push(entry);
      if (note.existingNoteId !== null) byExisting.set(note.existingNoteId, entry);
    }

    const now = new Date();
    let created = 0;
    for (const entry of entries) {
      const existing =
        entry.existingNoteId === null
          ? undefined
          : tx
              .select()
              .from(notes)
              .where(and(eq(notes.id, entry.existingNoteId), eq(notes.bookId, bookId)))
              .get();

      let noteId: number;
      if (existing) {
        noteId = existing.id;
        // Un titre modifié à la main n'est jamais réécrit. L'analyse, elle, est
        // à refaire : la note a reçu de nouveaux passages.
        tx.update(notes)
          .set({
            ...(existing.userEdited ? {} : { title: entry.title, promptVersion }),
            analysis: null,
            analysisPromptVersion: null,
            updatedAt: now,
          })
          .where(eq(notes.id, noteId))
          .run();
      } else {
        // Nouvelle note (ou note existante supprimée par le lecteur pendant l'appel).
        noteId = tx
          .insert(notes)
          .values({
            bookId,
            sessionId,
            title: entry.title,
            promptVersion,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: notes.id })
          .get().id;
        created++;
      }

      tx.insert(notePassages)
        .values([...entry.passageIds].map((passageId) => ({ noteId, passageId })))
        .onConflictDoNothing()
        .run();
    }

    // 4. Étape suivante : l'analyse des notes touchées.
    tx.update(readingSessions)
      .set({ consolidationStep: 'analysis', error: null })
      .where(eq(readingSessions.id, sessionId))
      .run();

    return { created, touched: entries.length, merged };
  });
}
