import { createBrowserRouter, Navigate } from 'react-router';
import { LoginScreen } from './features/auth/LoginScreen';
import { RequireAuth } from './features/auth/RequireAuth';
import { LibraryScreen } from './features/library/LibraryScreen';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginScreen /> },
  {
    element: <RequireAuth />,
    children: [{ path: '/', element: <LibraryScreen /> }],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
