import { normalizeIsbn, type BookLookupResult, type CreateBookBody } from '@trace/shared';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useBookLookup, useCreateBook, useLibrary } from '../../api/books';
import { useEndSession } from '../../api/sessions';
import { Button } from '../../components/Button';
import { IconArrowRight, IconCheck } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { Sheet } from '../../components/Sheet';
import { Spinner } from '../../components/Spinner';
import { useDebouncedValue } from '../../lib/hooks';
import { joinMeta, plural, titleInitials } from '../../lib/format';
import { SessionConflictDialog } from '../session/useStartReading';
import styles from './AddBookSheet.module.css';

const SEARCH_DELAY_MS = 400;

type Manual = { title: string; author: string; year: string; isbn: string };

/** Écran 2 — Nouveau livre : recherche Open Library, ou saisie à la main. */
export function AddBookSheet() {
  const navigate = useNavigate();
  const library = useLibrary();
  const createBook = useCreateBook();
  const endSession = useEndSession();

  const [query, setQuery] = useState('');
  const debounced = useDebouncedValue(query.trim(), SEARCH_DELAY_MS);
  const lookup = useBookLookup(debounced);
  const [selected, setSelected] = useState<BookLookupResult | null>(null);
  const [manualMode, setManualMode] = useState(false);
  const [manual, setManual] = useState<Manual>({ title: '', author: '', year: '', isbn: '' });
  const [confirmingConflict, setConfirmingConflict] = useState(false);

  const close = () => void navigate('/', { replace: true });

  const manualYear = manual.year.trim() === '' ? null : Number(manual.year);
  const manualIsbn = manual.isbn.trim() === '' ? null : normalizeIsbn(manual.isbn);
  const manualIsbnValid = manual.isbn.trim() === '' || manualIsbn !== null;
  const manualValid =
    manual.title.trim() !== '' && (manualYear === null || Number.isInteger(manualYear)) && manualIsbnValid;

  const body: Omit<CreateBookBody, 'startSession'> | null = manualMode
    ? manualValid
      ? { title: manual.title.trim(), author: manual.author.trim() || null, year: manualYear, isbn: manualIsbn }
      : null
    : selected
      ? {
          title: selected.title,
          author: selected.author,
          year: selected.year,
          openLibraryId: selected.openLibraryId,
          coverId: selected.coverId,
          isbn: selected.isbn,
        }
      : null;

  const create = (startSession: boolean) => {
    if (!body) return;
    createBook.mutate(
      { ...body, startSession },
      {
        onSuccess: ({ sessionId }) => {
          if (sessionId) void navigate(`/sessions/${sessionId}`, { replace: true });
          else close();
        },
      },
    );
  };

  const startReading = () => {
    // Une seule session active à la fois : on propose de terminer celle en cours.
    if (library.data?.activeSession) setConfirmingConflict(true);
    else create(true);
  };

  const confirmConflict = async () => {
    const active = library.data?.activeSession;
    if (!active) return;
    try {
      await endSession.mutateAsync(active.id);
    } catch {
      return;
    }
    setConfirmingConflict(false);
    create(true);
  };

  const results = lookup.data?.results ?? [];
  const searching = debounced.length >= 2 && lookup.isFetching;

  return (
    <Sheet
      open
      full
      onClose={close}
      title="Nouveau livre"
      footer={
        <>
          <Button variant="outline" className={styles.later} disabled={!body} loading={createBook.isPending && !createBook.variables?.startSession} onClick={() => create(false)}>
            Plus tard
          </Button>
          <Button
            className={styles.primary}
            disabled={!body}
            loading={createBook.isPending && createBook.variables?.startSession === true}
            onClick={startReading}
          >
            Commencer à lire
            <IconArrowRight />
          </Button>
        </>
      }
    >
      {!manualMode ? (
        <>
          <label className={styles.field}>
            <MonoLabel>Titre, auteur ou ISBN</MonoLabel>
            <span className={styles.searchBox}>
              <input
                className={styles.input}
                type="search"
                enterKeyHint="search"
                autoFocus
                autoComplete="off"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setSelected(null);
                }}
              />
              {searching && <Spinner size={20} />}
            </span>
          </label>

          {debounced.length >= 2 && lookup.data && (
            <MonoLabel className={styles.resultsLabel}>
              {lookup.data.unavailable
                ? 'Open Library ne répond pas'
                : `${plural(results.length, 'résultat')} · Open Library`}
            </MonoLabel>
          )}
          {lookup.data?.unavailable && (
            <p className={styles.hint}>La recherche est indisponible pour l’instant. Saisis le livre à la main.</p>
          )}

          <ul className={styles.results}>
            {results.map((result) => {
              const isSelected = selected?.openLibraryId === result.openLibraryId;
              return (
                <li key={result.openLibraryId}>
                  <button
                    type="button"
                    className={[styles.result, isSelected && styles.selected].filter(Boolean).join(' ')}
                    aria-pressed={isSelected}
                    onClick={() => setSelected(isSelected ? null : result)}
                  >
                    <span className={styles.thumb} aria-hidden="true">
                      {titleInitials(result.title)}
                    </span>
                    <span className={styles.resultText}>
                      <span className={styles.resultTitle}>{result.title}</span>
                      <span className={styles.muted}>{joinMeta(result.author, result.year)}</span>
                      {isSelected && !result.isbn && (
                        <span className={styles.muted}>Pas d’ISBN connu : pas de synthèse du livre.</span>
                      )}
                    </span>
                    {isSelected && (
                      <span className={styles.check} aria-hidden="true">
                        <IconCheck size={18} />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          <p className={styles.manualLink}>
            Pas dans la liste ?{' '}
            <button
              type="button"
              className={styles.link}
              onClick={() => {
                setManualMode(true);
                setManual((m) => ({ ...m, title: m.title || query.trim() }));
              }}
            >
              Saisir à la main
            </button>
          </p>
        </>
      ) : (
        <form
          className={styles.manual}
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            startReading();
          }}
        >
          <label className={styles.field}>
            <MonoLabel>Titre</MonoLabel>
            <input
              className={styles.input}
              autoFocus
              required
              value={manual.title}
              onChange={(event) => setManual({ ...manual, title: event.target.value })}
            />
          </label>
          <label className={styles.field}>
            <MonoLabel>Auteur · facultatif</MonoLabel>
            <input
              className={styles.input}
              value={manual.author}
              onChange={(event) => setManual({ ...manual, author: event.target.value })}
            />
          </label>
          <label className={styles.field}>
            <MonoLabel>Année · facultatif</MonoLabel>
            <input
              className={styles.input}
              inputMode="numeric"
              pattern="-?[0-9]*"
              value={manual.year}
              aria-invalid={manual.year.trim() !== '' && !Number.isInteger(manualYear)}
              onChange={(event) => setManual({ ...manual, year: event.target.value })}
            />
          </label>
          <label className={styles.field}>
            <MonoLabel>ISBN · pour la synthèse du livre</MonoLabel>
            <input
              className={styles.input}
              inputMode="numeric"
              autoComplete="off"
              value={manual.isbn}
              aria-invalid={!manualIsbnValid}
              onChange={(event) => setManual({ ...manual, isbn: event.target.value })}
            />
          </label>
          <p className={styles.manualLink}>
            <button type="button" className={styles.link} onClick={() => setManualMode(false)}>
              Revenir à la recherche
            </button>
          </p>
        </form>
      )}

      {createBook.isError && (
        <p className={styles.error} role="alert">
          {createBook.error.message}
        </p>
      )}

      <SessionConflictDialog
        conflict={
          confirmingConflict && library.data?.activeSession
            ? { sessionId: library.data.activeSession.id, book: library.data.activeSession.book }
            : null
        }
        loading={endSession.isPending}
        error={endSession.error?.message ?? null}
        onConfirm={() => void confirmConflict()}
        onCancel={() => {
          endSession.reset();
          setConfirmingConflict(false);
        }}
      />
    </Sheet>
  );
}
