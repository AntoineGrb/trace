import type { BookDetail, FurtherDto, SynthesisDto } from '@trace/shared';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useDeleteBook, useUpdateBook } from '../../api/books';
import { isFurtherRunning } from '../../api/further';
import { useUpdateSynthesis } from '../../api/synthesis';
import { Button } from '../../components/Button';
import { ConfirmSheet } from '../../components/ConfirmSheet';
import forms from '../../components/forms.module.css';
import { IconButton } from '../../components/IconButton';
import { IconClose, IconPencil, IconPlus, IconTrash } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { Sheet } from '../../components/Sheet';
import { plural } from '../../lib/format';
import styles from './BookMenu.module.css';
import { FurtherEditSheet } from './FurtherEditSheet';

type View = 'menu' | 'book' | 'synthesis' | 'further' | 'delete';

type Props = {
  book: BookDetail;
  synthesis: SynthesisDto | null;
  further: FurtherDto | null;
  open: boolean;
  onClose: () => void;
};

/** Menu « … » de la fiche livre et les feuilles qu'il ouvre. */
export function BookMenu({ book, synthesis, further, open, onClose }: Props) {
  const [view, setView] = useState<View>('menu');

  const close = () => {
    setView('menu');
    onClose();
  };

  if (!open) return null;

  if (view === 'book') return <EditBookSheet book={book} onClose={close} />;
  if (view === 'synthesis' && synthesis) return <EditSynthesisSheet bookId={book.id} synthesis={synthesis} onClose={close} />;
  if (view === 'further' && further?.content) {
    return <FurtherEditSheet bookId={book.id} content={further.content} onClose={close} />;
  }
  if (view === 'delete') return <DeleteBookDialog book={book} onClose={close} />;

  const furtherEditable = Boolean(further?.content) && !isFurtherRunning(further);

  return (
    <Sheet open onClose={close} title="Options" compact>
      <ul className={styles.menu}>
        <li>
          <button type="button" className={styles.item} onClick={() => setView('book')}>
            <IconPencil size={20} />
            Modifier le livre
          </button>
        </li>
        <li>
          <button
            type="button"
            className={styles.item}
            disabled={!synthesis}
            onClick={() => setView('synthesis')}
          >
            <IconPencil size={20} />
            Modifier la synthèse
          </button>
        </li>
        <li>
          <button
            type="button"
            className={styles.item}
            disabled={!furtherEditable}
            onClick={() => setView('further')}
          >
            <IconPencil size={20} />
            Modifier Plus loin
          </button>
        </li>
        <li>
          <button type="button" className={`${styles.item} ${styles.danger}`} onClick={() => setView('delete')}>
            <IconTrash size={20} />
            Supprimer le livre
          </button>
        </li>
      </ul>
    </Sheet>
  );
}

function EditBookSheet({ book, onClose }: { book: BookDetail; onClose: () => void }) {
  const update = useUpdateBook(book.id);
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author ?? '');
  const [year, setYear] = useState(book.year === null ? '' : String(book.year));

  const yearNumber = year.trim() === '' ? null : Number(year);
  const yearValid = yearNumber === null || Number.isInteger(yearNumber);
  const valid = title.trim() !== '' && yearValid;

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!valid) return;
    update.mutate({ title: title.trim(), author: author.trim() || null, year: yearNumber }, { onSuccess: onClose });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Modifier le livre"
      footer={
        <Button block disabled={!valid} loading={update.isPending} onClick={() => submit()}>
          Enregistrer
        </Button>
      }
    >
      <form className={forms.form} onSubmit={submit}>
        <label className={forms.field}>
          <MonoLabel>Titre</MonoLabel>
          <input
            className={forms.input}
            value={title}
            maxLength={300}
            aria-invalid={title.trim() === ''}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className={forms.field}>
          <MonoLabel>Auteur · facultatif</MonoLabel>
          <input className={forms.input} value={author} maxLength={200} onChange={(event) => setAuthor(event.target.value)} />
        </label>
        <label className={forms.field}>
          <MonoLabel>Année · facultatif</MonoLabel>
          <input
            className={`${forms.input} ${forms.short}`}
            inputMode="numeric"
            value={year}
            aria-invalid={!yearValid}
            onChange={(event) => setYear(event.target.value)}
          />
        </label>
        {update.isError && (
          <p className={forms.error} role="alert">
            {update.error.message}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

function EditSynthesisSheet({
  bookId,
  synthesis,
  onClose,
}: {
  bookId: number;
  synthesis: SynthesisDto;
  onClose: () => void;
}) {
  const update = useUpdateSynthesis(bookId);
  const [summary, setSummary] = useState(synthesis.summary);
  const [ideas, setIdeas] = useState(synthesis.keyIdeas);

  const cleaned = ideas.map((idea) => idea.trim()).filter(Boolean);
  const valid = summary.trim() !== '' && cleaned.length > 0;

  const save = () => {
    if (!valid) return;
    update.mutate({ summary: summary.trim(), keyIdeas: cleaned }, { onSuccess: onClose });
  };

  return (
    <Sheet
      open
      full
      onClose={onClose}
      title="Modifier la synthèse"
      footer={
        <Button block disabled={!valid} loading={update.isPending} onClick={save}>
          Enregistrer
        </Button>
      }
    >
      <div className={forms.form}>
        <p className={forms.warning}>
          Elle sera régénérée à la fin de ta prochaine session : tes modifications seront alors remplacées.
        </p>
        <label className={forms.field}>
          <MonoLabel>En bref</MonoLabel>
          <textarea
            className={forms.textarea}
            rows={6}
            value={summary}
            aria-invalid={summary.trim() === ''}
            onChange={(event) => setSummary(event.target.value)}
          />
          <span className={forms.hint}>Entoure une expression de ** pour la surligner.</span>
        </label>

        <div className={forms.field}>
          <MonoLabel>Idées clés</MonoLabel>
          <ol className={styles.ideas}>
            {ideas.map((idea, index) => (
              <li key={index} className={styles.idea}>
                <span className={styles.ideaNumber}>{String(index + 1).padStart(2, '0')}</span>
                <textarea
                  className={`${forms.textarea} ${styles.ideaInput}`}
                  rows={2}
                  value={idea}
                  aria-label={`Idée clé ${index + 1}`}
                  onChange={(event) => setIdeas(ideas.map((v, i) => (i === index ? event.target.value : v)))}
                />
                <IconButton
                  label={`Retirer l’idée ${index + 1}`}
                  className={styles.remove}
                  onClick={() => setIdeas(ideas.filter((_, i) => i !== index))}
                >
                  <IconClose size={18} />
                </IconButton>
              </li>
            ))}
          </ol>
          {ideas.length < 20 && (
            <Button variant="outline" size="md" icon={<IconPlus />} onClick={() => setIdeas([...ideas, ''])}>
              Ajouter une idée
            </Button>
          )}
        </div>

        {update.isError && (
          <p className={forms.error} role="alert">
            {update.error.message}
          </p>
        )}
      </div>
    </Sheet>
  );
}

function DeleteBookDialog({ book, onClose }: { book: BookDetail; onClose: () => void }) {
  const navigate = useNavigate();
  const remove = useDeleteBook();
  return (
    <ConfirmSheet
      open
      title="Supprimer ce livre ?"
      confirmLabel="Supprimer définitivement"
      danger
      loading={remove.isPending}
      error={remove.error?.message ?? null}
      onConfirm={() =>
        remove.mutate(book.id, {
          onSuccess: () => {
            onClose();
            void navigate('/', { replace: true });
          },
        })
      }
      onCancel={onClose}
    >
      <strong>{book.title}</strong> et tout son contenu seront effacés :{' '}
      {plural(book.notesCount, 'note')}, {plural(book.sessionsCount, 'session')}, les passages et la synthèse. Impossible
      de revenir en arrière.
    </ConfirmSheet>
  );
}
