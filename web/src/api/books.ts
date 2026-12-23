import type {
  BookDetail,
  BookLookupResponse,
  CreateBookBody,
  CreateBookResponse,
  LibraryResponse,
  UpdateBookBody,
} from '@trace/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import { queryKeys } from './queryClient';

export const coverUrl = (bookId: number): string => `/api/books/${bookId}/cover`;

/** Écran 1 : livres, total de notes et session active. */
export function useLibrary() {
  return useQuery({
    queryKey: queryKeys.library,
    queryFn: ({ signal }) => api<LibraryResponse>('/books', { signal }),
  });
}

/** Fiche livre. Interrogée toutes les 3 s tant que des notes ou la synthèse sont en cours de mise à jour. */
export function useBook(id: number) {
  return useQuery({
    queryKey: queryKeys.book(id),
    queryFn: ({ signal }) => api<BookDetail>(`/books/${id}`, { signal }),
    refetchInterval: (query) => (query.state.data?.updating ? 3_000 : false),
  });
}

export function useUpdateBook(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateBookBody) => api<unknown>(`/books/${id}`, { method: 'PATCH', body }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.book(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.library });
      // Un nouvel ISBN relance la synthèse du livre.
      void queryClient.invalidateQueries({ queryKey: queryKeys.synthesis(id) });
    },
  });
}

export function useDeleteBook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api<void>(`/books/${id}`, { method: 'DELETE' }),
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: queryKeys.book(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.library });
    },
  });
}

/** Recherche Open Library (via le serveur). */
export function useBookLookup(q: string) {
  return useQuery({
    queryKey: queryKeys.lookup(q),
    queryFn: ({ signal }) => api<BookLookupResponse>(`/books/lookup?q=${encodeURIComponent(q)}`, { signal }),
    enabled: q.length >= 2,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
}

export function useCreateBook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateBookBody) => api<CreateBookResponse>('/books', { method: 'POST', body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.library }),
  });
}
