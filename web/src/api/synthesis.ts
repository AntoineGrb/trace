import type { SynthesisDto, SynthesisResponse } from '@trace/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import { queryKeys } from './queryClient';

export const isSynthesisRunning = (synthesis: SynthesisDto | null | undefined): boolean =>
  synthesis?.status === 'pending' || synthesis?.status === 'processing';

/** Synthèse du livre et points clés. Interrogé toutes les 3 s tant que la synthèse est en cours de rédaction. */
export function useSynthesis(bookId: number) {
  return useQuery({
    queryKey: queryKeys.synthesis(bookId),
    queryFn: ({ signal }) => api<SynthesisResponse>(`/books/${bookId}/synthesis`, { signal }),
    refetchInterval: (query) => (isSynthesisRunning(query.state.data?.synthesis) ? 3_000 : false),
  });
}

/** Génère ou régénère la synthèse du livre (la demande part en file côté serveur). */
export function useRequestSynthesis(bookId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<SynthesisResponse>(`/books/${bookId}/synthesis`, { method: 'POST' }),
    onSuccess: (data) => queryClient.setQueryData(queryKeys.synthesis(bookId), data),
  });
}
