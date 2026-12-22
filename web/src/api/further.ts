import type { FurtherDto, FurtherResponse, UpdateFurtherBody } from '@trace/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import { queryKeys } from './queryClient';

export const isFurtherRunning = (further: FurtherDto | null | undefined): boolean =>
  further?.status === 'pending' || further?.status === 'processing';

/** « Plus loin ». Interrogé toutes les 3 s tant qu'une génération est en cours. */
export function useFurther(bookId: number) {
  return useQuery({
    queryKey: queryKeys.further(bookId),
    queryFn: ({ signal }) => api<FurtherResponse>(`/books/${bookId}/further`, { signal }),
    refetchInterval: (query) => (isFurtherRunning(query.state.data?.further) ? 3_000 : false),
  });
}

/** Génère ou régénère (la demande part en file côté serveur). */
export function useGenerateFurther(bookId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<FurtherResponse>(`/books/${bookId}/further`, { method: 'POST' }),
    onSuccess: (data) => queryClient.setQueryData(queryKeys.further(bookId), data),
  });
}

export function useUpdateFurther(bookId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateFurtherBody) =>
      api<FurtherResponse>(`/books/${bookId}/further`, { method: 'PATCH', body }),
    onSuccess: (data) => queryClient.setQueryData(queryKeys.further(bookId), data),
  });
}
