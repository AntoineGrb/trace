import type { NoteDto, PassageDto } from '@trace/shared';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { IconButton } from '../../components/IconButton';
import { IconPencil } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { joinMeta, pad2, pageLabel } from '../../lib/format';
import styles from './NoteCard.module.css';

type Props = {
  note: NoteDto;
  highlighted: boolean;
  onEdit: () => void;
  onEditPassage: (passage: PassageDto) => void;
};

/** Carte d'une note : pages, session, titre, reformulation, passages exacts dépliables, commentaire. */
export function NoteCard({ note, highlighted, onEdit, onEditPassage }: Props) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const meta = joinMeta(
    pageLabel(note.pageStart, note.pageEnd),
    note.sessionNumber !== null ? `Session ${pad2(note.sessionNumber)}` : null,
  );
  const passages = showAll ? note.passages : note.passages.slice(0, 1);
  const others = note.passages.length - 1;

  return (
    <article className={[styles.card, highlighted && styles.highlighted].filter(Boolean).join(' ')}>
      <div className={styles.top}>
        <MonoLabel>
          {meta}
          {note.userEdited && (
            <span className={styles.edited} title="Modifiée à la main : l’IA ne la réécrit plus">
              {meta ? ' · ' : ''}modifiée
            </span>
          )}
        </MonoLabel>
        <IconButton label="Modifier la note" className={styles.edit} onClick={onEdit}>
          <IconPencil size={20} />
        </IconButton>
      </div>

      <h3 className={styles.title}>{note.title}</h3>
      <p className={styles.reformulation}>{note.reformulation}</p>

      {note.passages.length > 0 &&
        (open ? (
          <div className={styles.passages}>
            {passages.map((passage, index) => (
              <figure key={passage.id} className={styles.paper}>
                <blockquote className={styles.quote}>
                  « <mark className={styles.highlight}>{passage.text}</mark> »
                </blockquote>
                <figcaption className={styles.caption}>
                  <span className={styles.captionText}>
                    Texte exact
                    {passage.page !== null && ` · p. ${passage.page}`}
                    {passage.unclear && <span className={styles.unclear}> · peu lisible</span>}
                    {index === 0 && !showAll && others > 0 && (
                      <>
                        {' · '}
                        <button type="button" className={styles.captionButton} onClick={() => setShowAll(true)}>
                          +{others} {others > 1 ? 'autres' : 'autre'}
                        </button>
                      </>
                    )}
                  </span>
                  <button type="button" className={styles.captionButton} onClick={() => onEditPassage(passage)}>
                    Corriger
                  </button>
                </figcaption>
              </figure>
            ))}
            <button
              type="button"
              className={styles.hide}
              onClick={() => {
                setOpen(false);
                setShowAll(false);
              }}
            >
              Masquer {note.passages.length > 1 && showAll ? 'les passages' : 'le passage'}
            </button>
          </div>
        ) : (
          <Button variant="outline" size="md" className={styles.toggle} onClick={() => setOpen(true)}>
            {note.passages.length > 1 ? 'Voir les passages exacts' : 'Voir le passage exact'}
          </Button>
        ))}

      {note.comment && (
        <div className={styles.comment}>
          <span className={styles.me} aria-label="Mon commentaire">
            MOI
          </span>
          <p>{note.comment}</p>
        </div>
      )}
    </article>
  );
}
