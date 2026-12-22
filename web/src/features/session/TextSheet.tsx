import { useState, type FormEvent } from 'react';
import { useTextCapture } from '../../api/sessions';
import { Button } from '../../components/Button';
import { MonoLabel } from '../../components/MonoLabel';
import { Sheet } from '../../components/Sheet';
import styles from './TextSheet.module.css';

/** Saisie d'un passage au clavier : il devient directement une page « prête ». */
export function TextSheet({ sessionId, open, onClose }: { sessionId: number; open: boolean; onClose: () => void }) {
  const textCapture = useTextCapture(sessionId);
  const [text, setText] = useState('');
  const [page, setPage] = useState('');

  const pageNumber = page.trim() === '' ? null : Number(page);
  const pageValid = pageNumber === null || (Number.isInteger(pageNumber) && pageNumber >= 0);
  const valid = text.trim() !== '' && pageValid;

  const close = () => {
    textCapture.reset();
    onClose();
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!valid) return;
    textCapture.mutate(
      { text: text.trim(), page: pageNumber },
      {
        onSuccess: () => {
          setText('');
          setPage('');
          close();
        },
      },
    );
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title="Texte"
      footer={
        <Button block disabled={!valid} loading={textCapture.isPending} onClick={() => submit()}>
          Ajouter
        </Button>
      }
    >
      <form className={styles.form} onSubmit={submit}>
        <label className={styles.field}>
          <MonoLabel>Recopie le passage</MonoLabel>
          <textarea
            className={styles.textarea}
            rows={6}
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <label className={styles.field}>
          <MonoLabel>Page · facultatif</MonoLabel>
          <input
            className={styles.input}
            inputMode="numeric"
            pattern="[0-9]*"
            value={page}
            aria-invalid={!pageValid}
            onChange={(event) => setPage(event.target.value)}
          />
        </label>
        {textCapture.isError && (
          <p className={styles.error} role="alert">
            {textCapture.error.message}
          </p>
        )}
      </form>
    </Sheet>
  );
}
