import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './IconButton.module.css';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Libellé accessible (l'icône seule n'est pas lue). */
  label: string;
  children: ReactNode;
};

/** Bouton rond à icône (retour, recherche, menu…). */
export function IconButton({ label, className, children, type = 'button', ...props }: Props) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={[styles.iconButton, className].filter(Boolean).join(' ')}
      {...props}
    >
      {children}
    </button>
  );
}
