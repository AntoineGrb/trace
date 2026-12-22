import type { SynthesisResponse, UpdateSynthesisBody } from '@trace/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import { queryKeys } from './queryClient';

export function useSynthesis(bookId: number) {
  return useQuery({
    queryKey: queryKeys.synthesis(bookId),
    queryFn: ({ signal }) => api<SynthesisResponse>(`/books/${bookId}/synthesis`, { signal }),
  });
}

export function useUpdateSynthesis(bookId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateSynthesisBody) =>
      api<SynthesisResponse>(`/books/${bookId}/synthesis`, { method: 'PATCH', body }),
    onSuccess: (data) => queryClient.setQueryData(queryKeys.synthesis(bookId), data),
  });
}
