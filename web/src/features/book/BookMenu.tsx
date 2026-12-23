import { normalizeIsbn, type BookDetail } from '@trace/shared';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useDeleteBook, useUpdateBook } from '../../api/books';
import { Button } from '../../components/Button';
import { ConfirmSheet } from '../../components/ConfirmSheet';
import forms from '../../components/forms.module.css';
import { IconPencil, IconTrash } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { Sheet } from '../../components/Sheet';
import { plural } from '../../lib/format';
import styles from './BookMenu.module.css';

type View = 'menu' | 'book' | 'delete';

type Props = {
  book: BookDetail;
  open: boolean;
  onClose: () => void;
};

/** Menu « … » de la fiche livre et les feuilles qu'il ouvre. */
export function BookMenu({ book, open, onClose }: Props) {
  const [view, setView] = useState<View>('menu');

  const close = () => {
    setView('menu');
    onClose();
  };

  if (!open) return null;

  if (view === 'book') return <EditBookSheet book={book} onClose={close} />;
  if (view === 'delete') return <DeleteBookDialog book={book} onClose={close} />;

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
  const [isbn, setIsbn] = useState(book.isbn ?? '');

  const yearNumber = year.trim() === '' ? null : Number(year);
  const yearValid = yearNumber === null || Number.isInteger(yearNumber);
  const isbnValue = isbn.trim() === '' ? null : normalizeIsbn(isbn);
  const isbnValid = isbn.trim() === '' || isbnValue !== null;
  const valid = title.trim() !== '' && yearValid && isbnValid;

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!valid) return;
    update.mutate(
      { title: title.trim(), author: author.trim() || null, year: yearNumber, isbn: isbnValue },
      { onSuccess: onClose },
    );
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
        <label className={forms.field}>
          <MonoLabel>ISBN · pour la synthèse du livre</MonoLabel>
          <input
            className={forms.input}
            inputMode="numeric"
            autoComplete="off"
            value={isbn}
            aria-invalid={!isbnValid}
            onChange={(event) => setIsbn(event.target.value)}
          />
          {isbnValue !== book.isbn && isbnValid && (
            <span className={forms.hint}>
              {isbnValue ? 'La synthèse du livre sera (re)générée.' : 'Sans ISBN, la synthèse du livre est retirée.'}
            </span>
          )}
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
