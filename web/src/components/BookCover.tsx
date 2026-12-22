import type { BookRef } from '@trace/shared';
import { useState } from 'react';
import { coverUrl } from '../api/books';
import styles from './BookCover.module.css';
import { IconBook } from './icons';

type Props = {
  book: Pick<BookRef, 'id' | 'title' | 'hasCover'>;
  /** Largeur en px ; la hauteur suit un ratio de couverture (≈ 1,4). */
  width: number;
  className?: string;
};

/** Couverture locale du livre, sinon placeholder sombre avec une icône de livre. */
export function BookCover({ book, width, className }: Props) {
  const [failed, setFailed] = useState(false);
  const style = { width, height: Math.round(width * 1.42) };
  const classes = [styles.cover, className].filter(Boolean).join(' ');

  if (!book.hasCover || failed) {
    return (
      <span className={`${classes} ${styles.placeholder}`} style={style} aria-hidden="true">
        <IconBook size={Math.max(18, Math.round(width / 3.6))} />
      </span>
    );
  }
  return (
    <img
      className={classes}
      style={style}
      src={coverUrl(book.id)}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
