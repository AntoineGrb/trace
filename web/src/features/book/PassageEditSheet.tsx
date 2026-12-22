import type { PassageDto } from '@trace/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { useUpdatePassage } from '../../api/notes';
import { Button } from '../../components/Button';
import forms from '../../components/forms.module.css';
import { MonoLabel } from '../../components/MonoLabel';
import { Sheet } from '../../components/Sheet';

type Props = { bookId: number; passage: PassageDto | null; onClose: () => void };

/** Correction d'un passage mal lu par l'IA : texte exact et page. */
export function PassageEditSheet({ bookId, passage, onClose }: Props) {
  const update = useUpdatePassage(bookId);
  const [text, setText] = useState('');
  const [page, setPage] = useState('');

  useEffect(() => {
    if (!passage) return;
    setText(passage.text);
    setPage(passage.page === null ? '' : String(passage.page));
    update.reset();
  }, [passage?.id]);

  if (!passage) return null;

  const pageNumber = page.trim() === '' ? null : Number(page);
  const pageValid = pageNumber === null || (Number.isInteger(pageNumber) && pageNumber >= 0);
  const valid = text.trim() !== '' && pageValid;

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!valid) return;
    update.mutate({ id: passage.id, body: { text: text.trim(), page: pageNumber } }, { onSuccess: onClose });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Corriger le passage"
      footer={
        <Button block disabled={!valid} loading={update.isPending} onClick={() => submit()}>
          Enregistrer
        </Button>
      }
    >
      <form className={forms.form} onSubmit={submit}>
        <p className={forms.hint}>Recopie le texte tel qu’il est imprimé dans le livre.</p>
        <label className={forms.field}>
          <MonoLabel>Texte exact</MonoLabel>
          <textarea
            className={forms.textarea}
            rows={6}
            value={text}
            aria-invalid={text.trim() === ''}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <label className={forms.field}>
          <MonoLabel>Page · facultatif</MonoLabel>
          <input
            className={`${forms.input} ${forms.short}`}
            inputMode="numeric"
            pattern="[0-9]*"
            value={page}
            aria-invalid={!pageValid}
            onChange={(event) => setPage(event.target.value)}
          />
        </label>
        {update.isError && (
          <p className={forms.error} role="alert">
            {update.error.message}
          </p>
        )}
      </form>
    </Sheet>
  );
}
