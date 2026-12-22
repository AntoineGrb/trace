import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter-tight/latin-800.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import './styles/tokens.css';
import './styles/global.css';

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { isUnauthorized } from './api/client';
import { router } from './router';

// Un 401 n'importe où renvoie vers l'écran de connexion.
const redirectOnUnauthorized = (error: unknown) => {
  if (isUnauthorized(error) && window.location.pathname !== '/login') {
    queryClient.clear();
    void router.navigate('/login', { replace: true });
  }
};

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: redirectOnUnauthorized }),
  mutationCache: new MutationCache({ onError: redirectOnUnauthorized }),
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => !isUnauthorized(error) && failureCount < 2,
      refetchOnWindowFocus: true,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
