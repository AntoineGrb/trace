import type { SessionConflictBody } from '@trace/shared';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { asSessionConflict, useEndSession, useStartSession } from '../../api/sessions';
import { ConfirmSheet } from '../../components/ConfirmSheet';

type Conflict = SessionConflictBody['conflict'];

/**
 * Démarre (ou reprend) une session sur un livre, puis ouvre l'écran 3. Si une
 * session est ouverte sur un autre livre, propose de la terminer d'abord.
 * Le composant appelant doit afficher `dialog`.
 */
export function useStartReading() {
  const navigate = useNavigate();
  const startSession = useStartSession();
  const endSession = useEndSession();
  const [pending, setPending] = useState<{ bookId: number; conflict: Conflict } | null>(null);

  const start = (bookId: number) => {
    startSession.mutate(bookId, {
      onSuccess: ({ sessionId }) => void navigate(`/sessions/${sessionId}`),
      onError: (error) => {
        const conflict = asSessionConflict(error);
        if (conflict) setPending({ bookId, conflict });
      },
    });
  };

  const confirm = async () => {
    if (!pending) return;
    try {
      await endSession.mutateAsync(pending.conflict.sessionId);
    } catch {
      return; // message affiché dans le dialogue
    }
    const { bookId } = pending;
    setPending(null);
    start(bookId);
  };

  const dialog = (
    <SessionConflictDialog
      conflict={pending?.conflict ?? null}
      loading={endSession.isPending}
      error={endSession.error?.message ?? null}
      onConfirm={() => void confirm()}
      onCancel={() => {
        endSession.reset();
        setPending(null);
      }}
    />
  );

  const error = startSession.error && !asSessionConflict(startSession.error) ? startSession.error.message : null;

  return { start, isPending: startSession.isPending || endSession.isPending, error, dialog };
}

export function SessionConflictDialog(props: {
  conflict: Conflict | null;
  loading: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmSheet
      open={props.conflict !== null}
      title="Session en cours"
      confirmLabel="Terminer et commencer"
      loading={props.loading}
      error={props.error}
      onConfirm={props.onConfirm}
      onCancel={props.onCancel}
    >
      Une session est ouverte sur <em>{props.conflict?.book.title}</em>. La terminer et commencer celle-ci ?
    </ConfirmSheet>
  );
}
