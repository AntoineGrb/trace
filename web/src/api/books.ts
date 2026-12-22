import type {
  BookDetail,
  BookLookupResponse,
  CreateBookBody,
  CreateBookResponse,
  LibraryResponse,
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

export function useBook(id: number) {
  return useQuery({
    queryKey: queryKeys.book(id),
    queryFn: ({ signal }) => api<BookDetail>(`/books/${id}`, { signal }),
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
