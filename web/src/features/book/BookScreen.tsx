import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useBook } from '../../api/books';
import { queryKeys } from '../../api/queryClient';
import { useSynthesis } from '../../api/synthesis';
import { BookCover } from '../../components/BookCover';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { IconButton } from '../../components/IconButton';
import { IconBack, IconCamera, IconMore } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { Spinner } from '../../components/Spinner';
import { Tabs } from '../../components/Tabs';
import { joinMeta, plural } from '../../lib/format';
import { useStartReading } from '../session/useStartReading';
import { BookMenu } from './BookMenu';
import styles from './BookScreen.module.css';
import { NotesTab } from './NotesTab';
import { SynthesisTab } from './SynthesisTab';

type Tab = 'synthese' | 'notes' | 'plus-loin';

const parseTab = (value: string | null): Tab => (value === 'notes' || value === 'plus-loin' ? value : 'synthese');

/** Écran 6 — Fiche livre : en-tête, « Reprendre la lecture », onglets Synthèse / Notes / Plus loin. */
export function BookScreen() {
  const bookId = Number(useParams().id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const book = useBook(bookId);
  const synthesis = useSynthesis(bookId);
  const reading = useStartReading();
  const [menuOpen, setMenuOpen] = useState(false);

  const tab = parseTab(params.get('tab'));
  const focusNoteId = Number(params.get('note')) || null;
  const setTab = (value: Tab) => setParams(value === 'synthese' ? {} : { tab: value }, { replace: true });

  // Fin de la consolidation : notes et synthèse sont relues.
  const updating = book.data?.updating ?? false;
  const wasUpdating = useRef(updating);
  useEffect(() => {
    if (wasUpdating.current && !updating) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.notes(bookId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.synthesis(bookId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.library });
    }
    wasUpdating.current = updating;
  }, [updating, bookId, queryClient]);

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
        <IconButton label="Options du livre" onClick={() => setMenuOpen(true)}>
          <IconMore />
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

      <div className={styles.tabs}>
        <Tabs
          label="Sections du livre"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'synthese', label: 'Synthèse' },
            { value: 'notes', label: data.notesCount > 0 ? `Notes · ${data.notesCount}` : 'Notes' },
            { value: 'plus-loin', label: 'Plus loin' },
          ]}
        />
      </div>

      {updating && (
        <p className={styles.updating} role="status">
          <span className={styles.updatingDot} />
          Notes et synthèse en cours de mise à jour…
        </p>
      )}

      <div className={styles.panel} role="tabpanel">
        {tab === 'synthese' && <SynthesisTab query={synthesis} />}
        {tab === 'notes' && <NotesTab bookId={bookId} focusNoteId={focusNoteId} />}
        {tab === 'plus-loin' && (
          <Card>
            <p className={styles.muted}>
              Contexte, concepts liés, critiques et questions à méditer : cette section arrive bientôt.
            </p>
          </Card>
        )}
      </div>

      <BookMenu
        book={data}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        synthesis={synthesis.data?.synthesis ?? null}
      />

      {reading.dialog}
    </main>
  );
}
