import type { SearchResponse, SearchType } from '@trace/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from './client';
import { queryKeys } from './queryClient';

/** Recherche plein texte. Les résultats précédents restent affichés pendant la frappe. */
export function useSearch(q: string, type: SearchType) {
  return useQuery({
    queryKey: queryKeys.search(q, type),
    queryFn: ({ signal }) =>
      api<SearchResponse>(`/search?q=${encodeURIComponent(q)}&type=${type}`, { signal }),
    enabled: q.length > 0,
    placeholderData: keepPreviousData,
  });
}
