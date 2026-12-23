import type { NoteDto, PassageDto } from '@trace/shared';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { IconButton } from '../../components/IconButton';
import { IconPencil, IconSparkle } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { joinMeta, pad2, pageLabel } from '../../lib/format';
import styles from './NoteCard.module.css';

type Props = {
  note: NoteDto;
  highlighted: boolean;
  onEdit: () => void;
  onEditPassage: (passage: PassageDto) => void;
};

/**
 * Carte d'une note : pages, session, titre, passages exacts (le contenu principal),
 * analyse de l'IA dépliable (avec les passages dans leur contexte), commentaire.
 */
export function NoteCard({ note, highlighted, onEdit, onEditPassage }: Props) {
  const [open, setOpen] = useState(false);

  const meta = joinMeta(
    pageLabel(note.pageStart, note.pageEnd),
    note.sessionNumber !== null ? `Session ${pad2(note.sessionNumber)}` : null,
  );
  const withContext = note.passages.filter((passage) => passage.contextBefore || passage.contextAfter);

  return (
    <article className={[styles.card, highlighted && styles.highlighted].filter(Boolean).join(' ')}>
      <div className={styles.top}>
        <MonoLabel>
          {meta}
          {note.userEdited && (
            <span className={styles.edited} title="Titre modifié à la main : l’IA ne le réécrit plus">
              {meta ? ' · ' : ''}modifiée
            </span>
          )}
        </MonoLabel>
        <IconButton label="Modifier la note" className={styles.edit} onClick={onEdit}>
          <IconPencil size={20} />
        </IconButton>
      </div>

      <h3 className={styles.title}>{note.title}</h3>

      <div className={styles.passages}>
        {note.passages.map((passage) => (
          <figure key={passage.id} className={styles.paper}>
            <blockquote className={styles.quote}>
              <mark className={styles.highlight}>{passage.text}</mark>
            </blockquote>
            <figcaption className={styles.caption}>
              <span className={styles.captionText}>
                {passage.page !== null ? `p. ${passage.page}` : 'Texte exact'}
                {passage.unclear && <span className={styles.unclear}> · peu lisible</span>}
              </span>
              <button type="button" className={styles.captionButton} onClick={() => onEditPassage(passage)}>
                Corriger
              </button>
            </figcaption>
          </figure>
        ))}
      </div>

      {open ? (
        <section className={styles.analysis}>
          <MonoLabel tone="ai" className={styles.analysisLabel}>
            <IconSparkle size={16} />
            Analyse de l’IA · à recouper
          </MonoLabel>
          {note.analysis ? (
            note.analysis.split(/\n\s*\n/).map((paragraph, index) => (
              <p key={index} className={styles.analysisText}>
                {paragraph}
              </p>
            ))
          ) : (
            <p className={styles.muted}>L’analyse n’est pas encore rédigée : elle le sera à la fin de la session.</p>
          )}

          {withContext.length > 0 && (
            <div className={styles.contexts}>
              <MonoLabel>Dans son contexte</MonoLabel>
              {withContext.map((passage) => (
                <p key={passage.id} className={styles.contextText}>
                  {passage.contextBefore && <span>{passage.contextBefore} </span>}
                  <mark className={styles.contextMark}>{passage.text}</mark>
                  {passage.contextAfter && <span> {passage.contextAfter}</span>}
                </p>
              ))}
            </div>
          )}

          <button type="button" className={styles.hide} onClick={() => setOpen(false)}>
            Masquer l’analyse
          </button>
        </section>
      ) : (
        <Button variant="outline" size="md" icon={<IconSparkle />} className={styles.toggle} onClick={() => setOpen(true)}>
          Voir l’analyse
        </Button>
      )}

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
