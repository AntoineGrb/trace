import type { AuthResponse, LoginBody } from '@trace/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';

export const meQueryKey = ['auth', 'me'] as const;

/** 200 si connecté ; une erreur 401 sinon. */
export function useMe() {
  return useQuery({
    queryKey: meQueryKey,
    queryFn: ({ signal }) => api<AuthResponse>('/auth/me', { signal }),
    staleTime: Infinity,
    retry: false,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: LoginBody) => api<AuthResponse>('/auth/login', { method: 'POST', body }),
    onSuccess: (data) => queryClient.setQueryData(meQueryKey, data),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<AuthResponse>('/auth/logout', { method: 'POST' }),
    onSettled: () => queryClient.clear(),
  });
}
