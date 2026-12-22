import type {
  CaptureDto,
  EndSessionResponse,
  SessionConflictBody,
  SessionDetail,
  SessionSummary,
  StartSessionResponse,
  TextCaptureBody,
} from '@trace/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, ApiError } from './client';
import { queryKeys } from './queryClient';

const POLL_MS = 3_000;

const isPending = (capture: CaptureDto) => capture.status === 'uploaded' || capture.status === 'processing';

/** Session et ses captures. Interrogée toutes les 3 s tant que l'IA lit une page. */
export function useSession(id: number) {
  return useQuery({
    queryKey: queryKeys.session(id),
    queryFn: ({ signal }) => api<SessionDetail>(`/sessions/${id}`, { signal }),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      return data.captures.some(isPending) || data.status === 'consolidating' ? POLL_MS : false;
    },
  });
}

/** Ajoute ou remplace une capture dans le cache de sa session (évite un clignotement avant le refetch). */
export function upsertCaptureInCache(queryClient: QueryClient, sessionId: number, capture: CaptureDto): void {
  queryClient.setQueryData<SessionDetail>(queryKeys.session(sessionId), (old) => {
    if (!old) return old;
    const captures = [...old.captures.filter((c) => c.id !== capture.id), capture].sort((a, b) => a.position - b.position);
    return { ...old, captures };
  });
}

/** Le 409 « une session est ouverte ailleurs », s'il s'agit de lui. */
export function asSessionConflict(error: unknown): SessionConflictBody['conflict'] | null {
  if (error instanceof ApiError && error.status === 409) {
    const body = error.body as Partial<SessionConflictBody> | undefined;
    return body?.conflict ?? null;
  }
  return null;
}

export function useStartSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (bookId: number) => api<StartSessionResponse>(`/books/${bookId}/sessions`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.library }),
  });
}

export function useEndSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: number) => api<EndSessionResponse>(`/sessions/${sessionId}/end`, { method: 'POST' }),
    onSuccess: (_data, sessionId) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.library });
      void queryClient.invalidateQueries({ queryKey: queryKeys.session(sessionId) });
      void queryClient.invalidateQueries({ queryKey: ['book'] });
    },
  });
}

export function useTextCapture(sessionId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TextCaptureBody) =>
      api<CaptureDto>(`/sessions/${sessionId}/captures/text`, { method: 'POST', body }),
    onSuccess: (capture) => {
      upsertCaptureInCache(queryClient, sessionId, capture);
      void queryClient.invalidateQueries({ queryKey: queryKeys.library });
    },
  });
}

export function useRetryCapture(sessionId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (captureId: number) => api<CaptureDto>(`/captures/${captureId}/retry`, { method: 'POST' }),
    onSuccess: (capture) => upsertCaptureInCache(queryClient, sessionId, capture),
    onError: () => queryClient.invalidateQueries({ queryKey: queryKeys.session(sessionId) }),
  });
}

export function useDeleteCapture(sessionId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (captureId: number) => api<void>(`/captures/${captureId}`, { method: 'DELETE' }),
    onSuccess: (_data, captureId) => {
      queryClient.setQueryData<SessionDetail>(queryKeys.session(sessionId), (old) =>
        old ? { ...old, captures: old.captures.filter((c) => c.id !== captureId) } : old,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.library });
    },
  });
}

/**
 * Écran 5 : bilan de la session. Interrogé toutes les 3 s tant que la
 * consolidation avance (elle s'arrête en cas d'erreur, jusqu'à « Relancer »).
 */
export function useSessionSummary(id: number) {
  return useQuery({
    queryKey: queryKeys.summary(id),
    queryFn: ({ signal }) => api<SessionSummary>(`/sessions/${id}/summary`, { signal }),
    refetchInterval: (query) => {
      const data = query.state.data;
      return data?.status === 'consolidating' && !data.error ? POLL_MS : false;
    },
  });
}

/** Commentaire de fin de session (« Ton mot de la fin »). */
export function useSaveSessionComment(sessionId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (comment: string | null) =>
      api<{ ok: true }>(`/sessions/${sessionId}`, { method: 'PATCH', body: { comment } }),
    onSuccess: (_data, comment) => {
      queryClient.setQueryData<SessionSummary>(queryKeys.summary(sessionId), (old) =>
        old ? { ...old, comment: comment?.trim() || null } : old,
      );
    },
  });
}

/** Relance une consolidation en erreur. */
export function useRetryConsolidation(sessionId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<SessionSummary>(`/sessions/${sessionId}/retry`, { method: 'POST' }),
    onSuccess: (summary) => queryClient.setQueryData(queryKeys.summary(sessionId), summary),
    onError: () => queryClient.invalidateQueries({ queryKey: queryKeys.summary(sessionId) }),
  });
}
