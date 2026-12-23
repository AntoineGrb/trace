import {
  SEARCH_MARK_START,
  type SearchBookRef,
  type SearchResponse,
  type SearchResult,
  type SearchType,
} from '@trace/shared';
import { sqlite } from '../db/client.js';
import { sessionNumber } from '../db/queries.js';

/** Nombre de lignes FTS lues avant regroupement (les compteurs portent dessus). */
const RAW_LIMIT = 300;
/** Résultats renvoyés au plus, après filtre par type. */
const RESULT_LIMIT = 50;
const MAX_TERMS = 8;

/**
 * Saisie → requête FTS5 sûre : découpage en mots (lettres et chiffres, les
 * caractères spéciaux FTS disparaissent), chaque mot devient un préfixe
 * `"mot"*` (« doute » trouve « douter »), combinés en ET. null si rien à chercher.
 */
export function toFtsQuery(input: string): string | null {
  const terms = input
    .normalize('NFC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((term) => term.length > 0)
    .slice(0, MAX_TERMS);
  if (terms.length === 0) return null;
  return terms.map((term) => `"${term}"*`).join(' ');
}

/** Longueur maximale de l'extrait d'une note trouvée par son titre. */
const EXCERPT_MAX = 180;

type IndexKind = 'book' | 'note' | 'passage' | 'session_comment' | 'note_comment';

type HitRow = {
  kind: IndexKind;
  ref_id: number;
  book_id: number;
  title_hl: string;
  body_snippet: string;
};

// Colonnes : 0 kind, 1 ref_id, 2 book_id, 3 title, 4 body. Le titre pèse plus lourd.
// Les marques char(2) / char(3) sont SEARCH_MARK_START / SEARCH_MARK_END (caractères
// de contrôle : ils ne figurent pas dans les textes).
const HITS_SQL = `
  SELECT kind, ref_id, book_id,
         highlight(search_index, 3, char(2), char(3)) AS title_hl,
         snippet(search_index, 4, char(2), char(3), '…', 24) AS body_snippet
  FROM search_index
  WHERE search_index MATCH ?
  ORDER BY bm25(search_index, 0, 0, 0, 3.0, 1.0)
  LIMIT ${RAW_LIMIT}`;

const hasMark = (text: string): boolean => text.includes(SEARCH_MARK_START);

const placeholders = (count: number): string => Array.from({ length: count }, () => '?').join(', ');

function selectByIds<T>(sql: (inList: string) => string, ids: number[]): T[] {
  if (ids.length === 0) return [];
  return sqlite.prepare(sql(placeholders(ids.length))).all(...ids) as T[];
}

/** Catégorie d'un résultat pour les puces de filtre. */
function typeOf(result: SearchResult): Exclude<SearchType, 'all'> {
  if (result.kind === 'comment') return 'comments';
  if (result.kind === 'book') return 'books';
  return 'notes';
}

/**
 * Recherche plein texte dans les livres, notes, passages et commentaires.
 * Les passages remontent à leur note ; un même note n'apparaît qu'une fois.
 */
export function search(input: string, type: SearchType): SearchResponse {
  const empty: SearchResponse = { results: [], counts: { all: 0, notes: 0, comments: 0, books: 0 } };
  const query = toFtsQuery(input);
  if (!query) return empty;

  let hits: HitRow[];
  try {
    hits = sqlite.prepare(HITS_SQL).all(query) as HitRow[];
  } catch {
    // Requête refusée par FTS5 (cas limite de saisie) : aucun résultat plutôt qu'une 500.
    return empty;
  }
  // Un commentaire de note est indexé avec le titre de sa note : il ne compte
  // que si le mot est dans le commentaire lui-même.
  hits = hits.filter((hit) => hit.kind !== 'note_comment' || hasMark(hit.body_snippet));
  if (hits.length === 0) return empty;

  // --- Données complémentaires, chargées en lot ---------------------------------

  const bookRows = selectByIds<{ id: number; title: string; author: string | null }>(
    (list) => `SELECT id, title, author FROM books WHERE id IN (${list})`,
    [...new Set(hits.map((hit) => hit.book_id))],
  );
  const bookById = new Map(bookRows.map((row) => [row.id, row]));
  const bookRef = (id: number): SearchBookRef => ({ id, title: bookById.get(id)?.title ?? '' });

  const passageIds = hits.filter((hit) => hit.kind === 'passage').map((hit) => hit.ref_id);
  const passageRows = selectByIds<{
    id: number;
    page: number | null;
    session_id: number;
    session_status: string;
    note_id: number | null;
  }>(
    (list) => `
      SELECT p.id, p.page, c.session_id, s.status AS session_status, np.note_id
      FROM passages p
      JOIN captures c ON c.id = p.capture_id
      JOIN reading_sessions s ON s.id = c.session_id
      LEFT JOIN note_passages np ON np.passage_id = p.id
      WHERE p.id IN (${list})`,
    passageIds,
  );
  const passageInfo = new Map<number, { page: number | null; activeSessionId: number | null; noteIds: number[] }>();
  for (const row of passageRows) {
    const info = passageInfo.get(row.id) ?? {
      page: row.page,
      activeSessionId: row.session_status === 'active' ? row.session_id : null,
      noteIds: [],
    };
    if (row.note_id !== null) info.noteIds.push(row.note_id);
    passageInfo.set(row.id, info);
  }

  const noteIds = new Set<number>();
  for (const hit of hits) {
    if (hit.kind === 'note' || hit.kind === 'note_comment') noteIds.add(hit.ref_id);
  }
  for (const info of passageInfo.values()) info.noteIds.forEach((id) => noteIds.add(id));
  const noteRows = selectByIds<{
    id: number;
    book_id: number;
    title: string;
    page_start: number | null;
    first_passage: string | null;
  }>(
    (list) => `
      SELECT n.id, n.book_id, n.title,
             (SELECT min(p.page) FROM note_passages np JOIN passages p ON p.id = np.passage_id
              WHERE np.note_id = n.id) AS page_start,
             (SELECT p.text FROM note_passages np JOIN passages p ON p.id = np.passage_id
              WHERE np.note_id = n.id ORDER BY p.page IS NULL, p.page, p.id LIMIT 1) AS first_passage
      FROM notes n WHERE n.id IN (${list})`,
    [...noteIds],
  );
  const noteById = new Map(noteRows.map((row) => [row.id, row]));

  // --- Regroupement, dans l'ordre de pertinence ----------------------------------

  const results: SearchResult[] = [];
  const noteResults = new Map<number, Extract<SearchResult, { kind: 'note' }>>();

  const addNote = (noteId: number, excerpt: string, page: number | null, fromPassage: boolean, titleHl?: string) => {
    const note = noteById.get(noteId);
    if (!note) return;
    const existing = noteResults.get(noteId);
    if (existing) {
      // Déjà présente (via un passage mieux classé) : on garde l'extrait, mais
      // le titre prend ses marques si la note elle-même correspond.
      if (titleHl && hasMark(titleHl) && !hasMark(existing.title)) existing.title = titleHl;
      return;
    }
    const result: Extract<SearchResult, { kind: 'note' }> = {
      kind: 'note',
      noteId,
      book: bookRef(note.book_id),
      page: page ?? note.page_start,
      title: titleHl ?? note.title,
      excerpt,
      fromPassage,
    };
    noteResults.set(noteId, result);
    results.push(result);
  };

  for (const hit of hits) {
    switch (hit.kind) {
      case 'note': {
        // Trouvée par son titre : l'extrait est son premier passage.
        const first = noteById.get(hit.ref_id)?.first_passage ?? '';
        const excerpt = first.length > EXCERPT_MAX ? `${first.slice(0, EXCERPT_MAX).trimEnd()}…` : first;
        addNote(hit.ref_id, excerpt, null, excerpt !== '', hit.title_hl);
        break;
      }
      case 'passage': {
        const info = passageInfo.get(hit.ref_id);
        if (!info) break;
        if (info.noteIds.length === 0) {
          results.push({
            kind: 'passage',
            passageId: hit.ref_id,
            book: bookRef(hit.book_id),
            page: info.page,
            excerpt: hit.body_snippet,
            activeSessionId: info.activeSessionId,
          });
        } else {
          for (const noteId of info.noteIds) addNote(noteId, hit.body_snippet, info.page, true);
        }
        break;
      }
      case 'note_comment':
        results.push({
          kind: 'comment',
          source: 'note',
          refId: hit.ref_id,
          book: bookRef(hit.book_id),
          noteId: hit.ref_id,
          context: noteById.get(hit.ref_id)?.title ?? '',
          excerpt: hit.body_snippet,
        });
        break;
      case 'session_comment':
        results.push({
          kind: 'comment',
          source: 'session',
          refId: hit.ref_id,
          book: bookRef(hit.book_id),
          noteId: null,
          context: `Session ${String(sessionNumber(hit.book_id, hit.ref_id)).padStart(2, '0')}`,
          excerpt: hit.body_snippet,
        });
        break;
      case 'book':
        results.push({
          kind: 'book',
          book: bookRef(hit.book_id),
          title: hit.title_hl,
          author: bookById.get(hit.book_id)?.author ?? null,
        });
        break;
    }
  }

  const counts: SearchResponse['counts'] = { all: results.length, notes: 0, comments: 0, books: 0 };
  for (const result of results) counts[typeOf(result)]++;

  const filtered = type === 'all' ? results : results.filter((result) => typeOf(result) === type);
  return { results: filtered.slice(0, RESULT_LIMIT), counts };
}
