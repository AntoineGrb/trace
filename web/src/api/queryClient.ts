import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { isUnauthorized } from './client';

// Un 401 n'importe où renvoie vers l'écran de connexion. La navigation est
// fournie par main.tsx : importer le routeur ici créerait un cycle de modules.
let onUnauthorized: () => void = () => window.location.assign('/login');

export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

const redirectOnUnauthorized = (error: unknown) => {
  if (isUnauthorized(error) && window.location.pathname !== '/login') {
    queryClient.clear();
    onUnauthorized();
  }
};

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: redirectOnUnauthorized }),
  mutationCache: new MutationCache({ onError: redirectOnUnauthorized }),
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => !isUnauthorized(error) && failureCount < 2,
      refetchOnWindowFocus: true,
    },
  },
});

/** Clés de cache React Query. */
export const queryKeys = {
  library: ['library'] as const,
  book: (id: number) => ['book', id] as const,
  session: (id: number) => ['session', id] as const,
  summary: (id: number) => ['session', id, 'summary'] as const,
  notes: (bookId: number) => ['book', bookId, 'notes'] as const,
  synthesis: (bookId: number) => ['book', bookId, 'synthesis'] as const,
  further: (bookId: number) => ['book', bookId, 'further'] as const,
  search: (q: string, type: string) => ['search', q, type] as const,
  lookup: (q: string) => ['lookup', q] as const,
};
