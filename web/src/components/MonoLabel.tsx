import type { HTMLAttributes } from 'react';
import styles from './MonoLabel.module.css';

type Props = HTMLAttributes<HTMLSpanElement> & {
  tone?: 'muted' | 'accent' | 'ok' | 'busy' | 'danger' | 'ai';
};

/** Étiquette en capitales monospace espacées (« TOUS LES LIVRES »). */
export function MonoLabel({ tone = 'muted', className, ...props }: Props) {
  return <span className={[styles.label, styles[tone], className].filter(Boolean).join(' ')} {...props} />;
}
