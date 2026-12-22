import type { ReactNode } from 'react';
import styles from './Mark.module.css';

/** Surlignage accent : expressions-clés de la synthèse, résultats de recherche. */
export function Mark({ children, className }: { children: ReactNode; className?: string }) {
  return <mark className={[styles.mark, className].filter(Boolean).join(' ')}>{children}</mark>;
}
