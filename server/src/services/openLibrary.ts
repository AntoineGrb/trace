import type { BookLookupResponse, BookLookupResult } from '@trace/shared';
import type { FastifyBaseLogger } from 'fastify';
import { config } from '../config.js';

const SEARCH_URL = 'https://openlibrary.org/search.json';
const TIMEOUT_MS = 8_000;
const MAX_RESULTS = 8;

type SearchDoc = {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
};

/** ISBN-10 ou ISBN-13 (tirets et espaces tolérés), normalisé ; sinon null. */
function asIsbn(query: string): string | null {
  const compact = query.replace(/[\s-]/g, '').toUpperCase();
  return /^(\d{9}[\dX]|\d{13})$/.test(compact) ? compact : null;
}

/**
 * Recherche un livre par titre, auteur ou ISBN. Ne lève jamais : en cas d'échec,
 * renvoie une liste vide avec `unavailable: true` (le front propose la saisie à la main).
 */
export async function lookupBooks(query: string, log: FastifyBaseLogger): Promise<BookLookupResponse> {
  const isbn = asIsbn(query);
  const params = new URLSearchParams({
    q: isbn ? `isbn:${isbn}` : query,
    fields: 'key,title,author_name,first_publish_year,cover_i',
    limit: String(MAX_RESULTS),
  });

  try {
    const response = await fetch(`${SEARCH_URL}?${params}`, {
      headers: { 'user-agent': config.OPENLIBRARY_USER_AGENT, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as { docs?: SearchDoc[] };

    const results: BookLookupResult[] = (data.docs ?? [])
      .filter((doc): doc is SearchDoc & { key: string; title: string } => Boolean(doc.key && doc.title))
      .slice(0, MAX_RESULTS)
      .map((doc) => ({
        openLibraryId: doc.key.split('/').pop() ?? doc.key,
        title: doc.title,
        author: doc.author_name?.[0] ?? null,
        year: doc.first_publish_year ?? null,
        coverId: doc.cover_i ?? null,
      }));
    return { results, unavailable: false };
  } catch (error) {
    log.warn({ err: error, query }, 'Open Library indisponible');
    return { results: [], unavailable: true };
  }
}
