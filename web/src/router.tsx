import { createBrowserRouter, Navigate } from 'react-router';
import { AddBookSheet } from './features/add-book/AddBookSheet';
import { LoginScreen } from './features/auth/LoginScreen';
import { RequireAuth } from './features/auth/RequireAuth';
import { BookScreen } from './features/book/BookScreen';
import { EditorScreen } from './features/editor/EditorScreen';
import { LibraryScreen } from './features/library/LibraryScreen';
import { SearchScreen } from './features/search/SearchScreen';
import { SessionScreen } from './features/session/SessionScreen';
import { SessionEndScreen } from './features/session-end/SessionEndScreen';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginScreen /> },
  {
    element: <RequireAuth />,
    children: [
      {
        path: '/',
        element: <LibraryScreen />,
        // La feuille « Nouveau livre » s'ouvre par-dessus la bibliothèque.
        children: [{ path: 'books/new', element: <AddBookSheet /> }],
      },
      { path: '/books/:id', element: <BookScreen /> },
      { path: '/search', element: <SearchScreen /> },
      { path: '/sessions/:id', element: <SessionScreen /> },
      { path: '/sessions/:id/edit', element: <EditorScreen /> },
      { path: '/sessions/:id/end', element: <SessionEndScreen /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
