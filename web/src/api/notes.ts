import type { NoteDto, NotesResponse, PassageDto, UpdateNoteBody, UpdatePassageBody } from '@trace/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from './client';
import { queryKeys } from './queryClient';

export function useBookNotes(bookId: number) {
  return useQuery({
    queryKey: queryKeys.notes(bookId),
    queryFn: ({ signal }) => api<NotesResponse>(`/books/${bookId}/notes`, { signal }),
  });
}

function patchNotes(queryClient: QueryClient, bookId: number, update: (notes: NoteDto[]) => NoteDto[]): void {
  queryClient.setQueryData<NotesResponse>(queryKeys.notes(bookId), (old) => (old ? { notes: update(old.notes) } : old));
}

export function useUpdateNote(bookId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: UpdateNoteBody }) =>
      api<NoteDto>(`/notes/${id}`, { method: 'PATCH', body }),
    onSuccess: (note) => {
      patchNotes(queryClient, bookId, (notes) => notes.map((n) => (n.id === note.id ? note : n)));
    },
  });
}

export function useDeleteNote(bookId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api<void>(`/notes/${id}`, { method: 'DELETE' }),
    onSuccess: (_data, id) => {
      patchNotes(queryClient, bookId, (notes) => notes.filter((n) => n.id !== id));
      void queryClient.invalidateQueries({ queryKey: queryKeys.book(bookId), exact: true });
      void queryClient.invalidateQueries({ queryKey: queryKeys.library });
    },
  });
}

export function useUpdatePassage(bookId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: UpdatePassageBody }) =>
      api<PassageDto>(`/passages/${id}`, { method: 'PATCH', body }),
    // La page peut changer l'ordre des notes : la liste est relue.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.notes(bookId) }),
  });
}
