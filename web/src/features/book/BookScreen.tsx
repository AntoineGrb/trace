import { useNavigate, useParams } from 'react-router';
import { useBook } from '../../api/books';
import { BookCover } from '../../components/BookCover';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { IconButton } from '../../components/IconButton';
import { IconBack, IconCamera } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { Spinner } from '../../components/Spinner';
import { joinMeta, plural } from '../../lib/format';
import { useStartReading } from '../session/useStartReading';
import styles from './BookScreen.module.css';

/**
 * Écran 6 — Fiche livre. Phase 1 : en-tête et « Reprendre la lecture » ;
 * les onglets Synthèse, Notes et Plus loin arrivent aux phases 2 et 4.
 */
export function BookScreen() {
  const bookId = Number(useParams().id);
  const navigate = useNavigate();
  const book = useBook(bookId);
  const reading = useStartReading();

  if (book.isPending) {
    return (
      <main className={`page ${styles.center}`}>
        <Spinner size={28} label="Chargement" />
      </main>
    );
  }
  if (book.isError) {
    return (
      <main className={`page ${styles.center}`}>
        <p className={styles.error}>{book.error.message}</p>
        <Button variant="outline" size="md" onClick={() => void navigate('/')}>
          Retour à la bibliothèque
        </Button>
      </main>
    );
  }

  const data = book.data;
  const resume = () => {
    if (data.activeSessionId) void navigate(`/sessions/${data.activeSessionId}`);
    else reading.start(data.id);
  };

  return (
    <main className="page">
      <header className={styles.top}>
        <IconButton label="Retour à la bibliothèque" onClick={() => void navigate('/')}>
          <IconBack />
        </IconButton>
      </header>

      <section className={styles.hero}>
        <BookCover book={data} width={92} className={styles.cover} />
        <div className={styles.heroText}>
          {(data.author || data.year) && <MonoLabel>{joinMeta(data.author, data.year)}</MonoLabel>}
          <h1 className={styles.title}>{data.title}</h1>
          <p className={styles.muted}>
            {plural(data.notesCount, 'note')} · {plural(data.sessionsCount, 'session')}
          </p>
        </div>
      </section>

      <Button block icon={<IconCamera />} loading={reading.isPending} onClick={resume}>
        Reprendre la lecture
      </Button>
      {reading.error && <p className={styles.error}>{reading.error}</p>}

      <Card className={styles.placeholder}>
        <p className={styles.muted}>La synthèse et les notes apparaîtront ici après ta première session.</p>
      </Card>

      {reading.dialog}
    </main>
  );
}
