import type { SearchResult, SearchType } from '@trace/shared';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useSearch } from '../../api/search';
import { Button } from '../../components/Button';
import { IconButton } from '../../components/IconButton';
import { IconBack, IconClose, IconSearch } from '../../components/icons';
import { Mark } from '../../components/Mark';
import { MonoLabel } from '../../components/MonoLabel';
import { Spinner } from '../../components/Spinner';
import { useDebouncedValue } from '../../lib/hooks';
import { bookColor, joinMeta, splitHighlight } from '../../lib/format';
import styles from './SearchScreen.module.css';

const TYPES: SearchType[] = ['all', 'notes', 'comments', 'books'];
const parseType = (value: string | null): SearchType => TYPES.find((type) => type === value) ?? 'all';

const CHIP_LABELS: Record<SearchType, string> = {
  all: 'Tout',
  notes: 'Notes',
  comments: 'Mes commentaires',
  books: 'Livres',
};

/** Texte avec les mots trouvés surlignés. */
function Highlighted({ text }: { text: string }) {
  return (
    <>
      {splitHighlight(text).map((part, index) =>
        part.marked ? <Mark key={index}>{part.text}</Mark> : <span key={index}>{part.text}</span>,
      )}
    </>
  );
}

/** Écran 7 — Recherche (« Retrouver »). La saisie et le filtre vivent dans l'URL. */
export function SearchScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [input, setInput] = useState(() => params.get('q') ?? '');
  const type = parseType(params.get('type'));
  const inputRef = useRef<HTMLInputElement>(null);

  const q = useDebouncedValue(input.trim(), 250);
  const search = useSearch(q, type);

  // La saisie est recopiée dans l'URL : le retour depuis une fiche retrouve la recherche.
  useEffect(() => {
    const next = new URLSearchParams();
    if (q) next.set('q', q);
    if (type !== 'all') next.set('type', type);
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  }, [q, type, params, setParams]);

  const setType = (value: SearchType) => {
    const next = new URLSearchParams(params);
    if (value === 'all') next.delete('type');
    else next.set('type', value);
    setParams(next, { replace: true });
  };

  const back = () => {
    // Arrivée directe (lien, rechargement) : pas d'historique dans l'app.
    if (location.key !== 'default') void navigate(-1);
    else void navigate('/');
  };

  const clear = () => {
    setInput('');
    inputRef.current?.focus();
  };

  const data = q ? search.data : undefined;
  const counts = data?.counts;

  return (
    <main className="page">
      <header className={styles.header}>
        <IconButton label="Retour" onClick={back}>
          <IconBack />
        </IconButton>
        <h1 className={styles.title}>Retrouver</h1>
      </header>

      <form
        role="search"
        className={styles.field}
        onSubmit={(event) => {
          event.preventDefault();
          inputRef.current?.blur();
        }}
      >
        <IconSearch className={styles.fieldIcon} />
        <input
          ref={inputRef}
          type="search"
          className={styles.input}
          value={input}
          placeholder="Un mot, une idée…"
          aria-label="Rechercher dans mes notes"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          onChange={(event) => setInput(event.target.value)}
        />
        {input && (
          <IconButton label="Effacer" className={styles.clear} onClick={clear}>
            <IconClose size={20} />
          </IconButton>
        )}
      </form>

      {counts && counts.all > 0 && (
        <div className={styles.chips} role="group" aria-label="Filtrer les résultats">
          {TYPES.filter((value) => value !== 'books' || counts.books > 0 || type === 'books').map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={type === value}
              className={[styles.chip, type === value && styles.chipActive].filter(Boolean).join(' ')}
              onClick={() => setType(value)}
            >
              {CHIP_LABELS[value]} · {counts[value]}
            </button>
          ))}
        </div>
      )}

      {!q && <p className={styles.hint}>Cherche un mot dans tes notes, passages et commentaires.</p>}

      {q && search.isPending && (
        <div className={styles.loading}>
          <Spinner size={24} label="Recherche" />
        </div>
      )}

      {q && search.isError && (
        <div className={styles.hint}>
          <p className={styles.error}>{search.error.message}</p>
          <Button variant="outline" size="md" onClick={() => void search.refetch()}>
            Réessayer
          </Button>
        </div>
      )}

      {data && data.results.length === 0 && (
        <p className={styles.hint}>
          {counts && counts.all > 0 ? 'Rien dans cette catégorie.' : `Aucun résultat pour « ${q} ».`}
        </p>
      )}

      {data && data.results.length > 0 && (
        <ul className={[styles.results, search.isPlaceholderData && styles.stale].filter(Boolean).join(' ')}>
          {data.results.map((result) => (
            <li key={resultKey(result)}>
              <ResultCard result={result} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

function resultKey(result: SearchResult): string {
  switch (result.kind) {
    case 'note':
      return `note-${result.noteId}`;
    case 'passage':
      return `passage-${result.passageId}`;
    case 'comment':
      return `comment-${result.source}-${result.refId}`;
    case 'book':
      return `book-${result.book.id}`;
  }
}

function resultLink(result: SearchResult): string {
  const book = `/books/${result.book.id}`;
  switch (result.kind) {
    case 'note':
      return `${book}?tab=notes&note=${result.noteId}`;
    case 'passage':
      return result.activeSessionId ? `/sessions/${result.activeSessionId}` : `${book}?tab=notes`;
    case 'comment':
      return result.noteId ? `${book}?tab=notes&note=${result.noteId}` : book;
    case 'book':
      return book;
  }
}

/** Pastille du livre, titre (tronqué si besoin) et page (toujours visible). */
function BookLabel({ bookId, title, page }: { bookId: number; title: string; page?: number | null }) {
  return (
    <MonoLabel className={styles.bookLabel}>
      <span className={styles.dot} style={{ background: bookColor(bookId) }} aria-hidden="true" />
      <span className={styles.bookLabelText}>{title}</span>
      {page != null && <span className={styles.bookLabelPage}>· p. {page}</span>}
    </MonoLabel>
  );
}

function ResultCard({ result }: { result: SearchResult }) {
  const to = resultLink(result);

  if (result.kind === 'comment') {
    return (
      <Link to={to} className={`${styles.card} ${styles.comment}`}>
        <span className={styles.me} aria-label="Mon commentaire">
          MOI
        </span>
        <span className={styles.commentBody}>
          <span className={styles.commentContext}>{joinMeta(result.book.title, result.context)}</span>
          <span className={styles.commentText}>
            <Highlighted text={result.excerpt} />
          </span>
        </span>
      </Link>
    );
  }

  if (result.kind === 'book') {
    return (
      <Link to={to} className={styles.card}>
        <BookLabel bookId={result.book.id} title="Livre" />
        <h2 className={styles.cardTitle}>
          <Highlighted text={result.title} />
        </h2>
        {result.author && <p className={styles.excerpt}>{result.author}</p>}
      </Link>
    );
  }

  if (result.kind === 'passage') {
    return (
      <Link to={to} className={styles.card}>
        <BookLabel bookId={result.book.id} title={result.book.title} page={result.page} />
        <p className={styles.passageTag}>
          {result.activeSessionId ? 'Passage exact · session en cours' : 'Passage exact · sans note'}
        </p>
        <p className={styles.excerpt}>
          « <Highlighted text={result.excerpt} /> »
        </p>
      </Link>
    );
  }

  return (
    <Link to={to} className={styles.card}>
      <BookLabel bookId={result.book.id} title={result.book.title} page={result.page} />
      <h2 className={styles.cardTitle}>
        <Highlighted text={result.title} />
      </h2>
      <p className={styles.excerpt}>
        {result.fromPassage ? (
          <>
            « <Highlighted text={result.excerpt} /> »
          </>
        ) : (
          <Highlighted text={result.excerpt} />
        )}
      </p>
    </Link>
  );
}
