import type { SearchResponse, SearchType } from '@trace/shared';
import type { FastifyInstance } from 'fastify';
import { search } from '../services/search.js';

const TYPES: readonly SearchType[] = ['all', 'notes', 'comments', 'books'];

export async function searchRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/search?q=&type= : recherche plein texte (FTS5).
  app.get('/api/search', async (request): Promise<SearchResponse> => {
    const { q, type } = request.query as { q?: unknown; type?: unknown };
    const query = typeof q === 'string' ? q.trim().slice(0, 200) : '';
    const searchType = TYPES.find((value) => value === type) ?? 'all';
    return search(query, searchType);
  });
}
