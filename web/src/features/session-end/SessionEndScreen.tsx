import type { SessionSummary } from '@trace/shared';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { api } from '../../api/client';
import { useRetryConsolidation, useSaveSessionComment, useSessionSummary } from '../../api/sessions';
import { Button } from '../../components/Button';
import { IconArrowRight, IconRetry } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { Spinner } from '../../components/Spinner';
import { pad2, plural } from '../../lib/format';
import styles from './SessionEndScreen.module.css';

const SAVE_DELAY_MS = 1_000;

/** Écran 5 — Fin de session : bilan, notes touchées et « mot de la fin ». */
export function SessionEndScreen() {
  const sessionId = Number(useParams().id);
  const navigate = useNavigate();
  const summary = useSessionSummary(sessionId);
  const data = summary.data;

  if (summary.isPending) {
    return (
      <main className={`page ${styles.center}`}>
        <Spinner size={28} label="Chargement" />
      </main>
    );
  }
  if (summary.isError || !data) {
    return (
      <main className={`page ${styles.center}`}>
        <p className={styles.error}>{summary.error?.message ?? 'Session introuvable.'}</p>
        <Button variant="outline" size="md" onClick={() => void navigate('/')}>
          Retour à la bibliothèque
        </Button>
      </main>
    );
  }
  // Session encore ouverte : le bilan n'a pas de sens, retour à l'écran de capture.
  if (data.status === 'active') return <Navigate to={`/sessions/${sessionId}`} replace />;

  return <SessionEnd summary={data} />;
}

function SessionEnd({ summary }: { summary: SessionSummary }) {
  const navigate = useNavigate();
  const retry = useRetryConsolidation(summary.id);
  const comment = useCommentDraft(summary);

  const consolidating = summary.status === 'consolidating';
  const readingPages = consolidating && summary.pendingCaptures > 0;
  const groupingNotes = consolidating && summary.consolidationStep === 'notes';
  const notesReady = !groupingNotes;

  const leave = (to: string) => {
    comment.flush();
    void navigate(to);
  };

  return (
    <main className={`page ${styles.page}`}>
      <MonoLabel className={styles.label}>
        Session {pad2(summary.number)} · {summary.durationMinutes} min · {summary.book.title}
      </MonoLabel>
      <h1 className={styles.title}>
        Belle session.
        <br />
        <span className={styles.titleMuted}>Voilà ce qui reste.</span>
      </h1>

      <div className={styles.stats}>
        <Stat value={summary.pagesRead} label={summary.pagesRead > 1 ? 'pages lues' : 'page lue'} />
        <Stat value={summary.passagesCount} label={summary.passagesCount > 1 ? 'passages' : 'passage'} />
        <Stat
          value={notesReady ? summary.notes.length : null}
          label={notesReady && summary.notes.length <= 1 ? 'note' : 'notes'}
          accent
        />
      </div>

      {summary.error ? (
        <div className={styles.failure} role="alert">
          <p>{summary.error}</p>
          <Button
            variant="outline"
            size="md"
            icon={<IconRetry />}
            loading={retry.isPending}
            onClick={() => retry.mutate()}
          >
            Relancer
          </Button>
          {retry.isError && <p className={styles.error}>{retry.error.message}</p>}
        </div>
      ) : null}

      {groupingNotes ? (
        !summary.error && (
          <>
            <ul className={styles.notes} aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <li key={i} className={`${styles.note} ${styles.skeleton}`} />
              ))}
            </ul>
            <p className={styles.status} role="status">
              <span className={styles.statusDot} />
              {readingPages ? 'L’IA finit de lire tes pages…' : 'L’IA regroupe tes passages…'}
            </p>
          </>
        )
      ) : summary.notes.length > 0 ? (
        <ol className={styles.notes}>
          {summary.notes.map((note, index) => (
            <li key={note.id}>
              <Link className={styles.note} to={`/books/${summary.book.id}?tab=notes&note=${note.id}`}>
                <span className={styles.noteNumber}>{pad2(index + 1)}</span>
                <span className={styles.noteTitle}>{note.title}</span>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.empty}>Aucune note cette fois : aucune page n’a pu être lue.</p>
      )}

      {consolidating && summary.consolidationStep !== 'notes' && !summary.error && (
        <p className={`${styles.status} ${styles.statusAi}`} role="status">
          <span className={styles.statusDot} />
          {summary.consolidationStep === 'analysis'
            ? 'L’IA analyse tes notes…'
            : 'Points clés du livre en cours de mise à jour…'}
        </p>
      )}
      {summary.ignoredCaptures > 0 && (
        <p className={styles.ignored}>
          {plural(summary.ignoredCaptures, 'page illisible ignorée', 'pages illisibles ignorées')}.
        </p>
      )}

      <label className={styles.commentField}>
        <MonoLabel>Ton mot de la fin · facultatif</MonoLabel>
        <textarea
          className={styles.comment}
          rows={4}
          placeholder="Ce qui t’a marqué, à quoi ça te fait penser…"
          value={comment.value}
          onChange={(event) => comment.setValue(event.target.value)}
        />
        {comment.error && <span className={styles.error}>{comment.error}</span>}
      </label>

      <div className={styles.footer}>
        <Button variant="outline" className={styles.skip} onClick={() => leave('/')}>
          Passer
        </Button>
        <Button variant="cream" className={styles.next} onClick={() => leave(`/books/${summary.book.id}`)}>
          Voir le livre
          <IconArrowRight />
        </Button>
      </div>
    </main>
  );
}

function Stat({ value, label, accent = false }: { value: number | null; label: string; accent?: boolean }) {
  return (
    <div className={[styles.stat, accent && styles.statAccent].filter(Boolean).join(' ')}>
      <span className={styles.statValue}>{value ?? '–'}</span>
      <span className={styles.statLabel}>{label}</span>
    </div>
  );
}

/**
 * Brouillon du commentaire : enregistré 1 s après la dernière frappe, et au
 * départ de l'écran (`flush`, ou démontage) s'il reste une modification.
 */
function useCommentDraft(summary: SessionSummary) {
  const save = useSaveSessionComment(summary.id);
  const [value, setValue] = useState(summary.comment ?? '');
  const saved = useRef(summary.comment ?? '');
  const latest = useRef(value);
  latest.current = value;

  const dirty = () => latest.current.trim() !== saved.current.trim();

  const persist = () => {
    if (!dirty()) return;
    const text = latest.current.trim();
    saved.current = text;
    save.mutate(text || null, {
      onError: () => {
        saved.current = '\u0000'; // à renvoyer à la prochaine occasion
      },
    });
  };

  useEffect(() => {
    if (!dirty()) return;
    const timer = setTimeout(persist, SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [value]);

  // Départ de l'écran (retour arrière compris) : envoi direct, sans attendre le cache.
  useEffect(
    () => () => {
      if (!dirty()) return;
      const text = latest.current.trim();
      saved.current = text;
      void api(`/sessions/${summary.id}`, { method: 'PATCH', body: { comment: text || null } }).catch(() => {});
    },
    [summary.id],
  );

  return { value, setValue, flush: persist, error: save.isError ? 'Le mot de la fin n’a pas pu être enregistré.' : null };
}
