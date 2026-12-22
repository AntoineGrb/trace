import { useEffect, useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './IconButton';
import { IconClose } from './icons';
import styles from './Sheet.module.css';

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Feuille plein écran (ex. « Nouveau livre ») plutôt qu'à hauteur du contenu. */
  full?: boolean;
  /** Dialogue court (confirmation) : titre plus petit. */
  compact?: boolean;
  children: ReactNode;
  footer?: ReactNode;
};

/** Feuille du bas avec poignée, fond assombri et fermeture par Échap. */
export function Sheet({ open, onClose, title, full = false, compact = false, children, footer }: Props) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className={styles.backdrop} onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={[styles.sheet, full && styles.full].filter(Boolean).join(' ')}
        onClick={(event) => event.stopPropagation()}
      >
        <div className={styles.handle} aria-hidden="true" />
        <header className={styles.header}>
          <h2 id={titleId} className={[styles.title, compact && styles.compactTitle].filter(Boolean).join(' ')}>
            {title}
          </h2>
          <IconButton label="Fermer" onClick={onClose}>
            <IconClose />
          </IconButton>
        </header>
        <div className={styles.body}>{children}</div>
        {footer && <footer className={styles.footer}>{footer}</footer>}
      </section>
    </div>,
    document.body,
  );
}
