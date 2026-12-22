import type { NoteDto } from '@trace/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { useDeleteNote, useUpdateNote } from '../../api/notes';
import { Button } from '../../components/Button';
import { ConfirmSheet } from '../../components/ConfirmSheet';
import forms from '../../components/forms.module.css';
import { MonoLabel } from '../../components/MonoLabel';
import { Sheet } from '../../components/Sheet';

type Props = { bookId: number; note: NoteDto | null; onClose: () => void };

/** Édition d'une note : titre, reformulation, commentaire ; suppression avec confirmation. */
export function NoteEditSheet({ bookId, note, onClose }: Props) {
  const update = useUpdateNote(bookId);
  const remove = useDeleteNote(bookId);
  const [title, setTitle] = useState('');
  const [reformulation, setReformulation] = useState('');
  const [comment, setComment] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!note) return;
    setTitle(note.title);
    setReformulation(note.reformulation);
    setComment(note.comment ?? '');
    setConfirmDelete(false);
    update.reset();
    remove.reset();
  }, [note?.id]);

  if (!note) return null;

  const valid = title.trim() !== '' && reformulation.trim() !== '';
  const textChanged = title.trim() !== note.title || reformulation.trim() !== note.reformulation;

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!valid) return;
    update.mutate(
      { id: note.id, body: { title: title.trim(), reformulation: reformulation.trim(), comment: comment.trim() || null } },
      { onSuccess: onClose },
    );
  };

  if (confirmDelete) {
    return (
      <ConfirmSheet
        open
        title="Supprimer cette note ?"
        confirmLabel="Supprimer"
        danger
        loading={remove.isPending}
        error={remove.error?.message ?? null}
        onConfirm={() => remove.mutate(note.id, { onSuccess: onClose })}
        onCancel={() => setConfirmDelete(false)}
      >
        <strong>{note.title}</strong> disparaîtra. Ses passages exacts restent dans le livre et dans la recherche.
      </ConfirmSheet>
    );
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Modifier la note"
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
            maxLength={200}
            aria-invalid={title.trim() === ''}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label className={forms.field}>
          <MonoLabel>Reformulation</MonoLabel>
          <textarea
            className={forms.textarea}
            rows={5}
            value={reformulation}
            aria-invalid={reformulation.trim() === ''}
            onChange={(event) => setReformulation(event.target.value)}
          />
        </label>
        {(textChanged || note.userEdited) && (
          <p className={forms.hint}>Une note modifiée à la main n’est plus jamais réécrite par l’IA.</p>
        )}
        <label className={forms.field}>
          <MonoLabel>Mon commentaire</MonoLabel>
          <textarea
            className={forms.textarea}
            rows={3}
            placeholder="Ce que ça t’évoque…"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
        </label>
        {update.isError && (
          <p className={forms.error} role="alert">
            {update.error.message}
          </p>
        )}
        <button type="button" className={forms.dangerLink} onClick={() => setConfirmDelete(true)}>
          Supprimer la note
        </button>
      </form>
    </Sheet>
  );
}
