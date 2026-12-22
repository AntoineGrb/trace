import type { ReactNode } from 'react';
import { Button } from './Button';
import styles from './ConfirmSheet.module.css';
import { Sheet } from './Sheet';

type Props = {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** Action destructrice : bouton crème plutôt qu'accent, texte d'alerte. */
  danger?: boolean;
  loading?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Demande de confirmation dans une feuille du bas. */
export function ConfirmSheet({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Annuler',
  danger = false,
  loading = false,
  error,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <Sheet
      open={open}
      onClose={onCancel}
      title={title}
      compact
      footer={
        <>
          <Button variant="outline" size="md" className={styles.cancel} onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'cream' : 'accent'} size="md" className={styles.confirm} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className={styles.text}>{children}</div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </Sheet>
  );
}
