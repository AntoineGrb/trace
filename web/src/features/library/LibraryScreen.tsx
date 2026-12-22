import { Link, Outlet, useNavigate } from 'react-router';
import { useLogout } from '../../api/auth';
import { useLibrary } from '../../api/books';
import { BookCover } from '../../components/BookCover';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { IconButton } from '../../components/IconButton';
import { IconBook, IconCamera, IconPlus, IconSearch } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { Spinner } from '../../components/Spinner';
import { joinMeta, plural } from '../../lib/format';
import styles from './LibraryScreen.module.css';

/** Écran 1 — Bibliothèque. La feuille « Nouveau livre » s'ouvre par-dessus (route enfant). */
export function LibraryScreen() {
  const navigate = useNavigate();
  const logout = useLogout();
  const library = useLibrary();
  const data = library.data;
  const active = data?.activeSession ?? null;

  return (
    <main className={`page ${styles.page}`}>
      <header className={styles.header}>
        <div>
          <MonoLabel>
            {data ? `${plural(data.books.length, 'livre')} · ${plural(data.totalNotes, 'note')}` : ' '}
          </MonoLabel>
          <h1 className={styles.title}>
            Ma
            <br />
            <span className={styles.titleMark}>bibliothèque</span>
          </h1>
        </div>
        {/* La recherche arrive à la phase 3. */}
        <IconButton label="Rechercher" disabled>
          <IconSearch />
        </IconButton>
      </header>

      {library.isPending && (
        <div className={styles.loading}>
          <Spinner size={28} label="Chargement" />
        </div>
      )}

      {library.isError && (
        <Card className={styles.empty}>
          <p className={styles.errorText}>{library.error.message}</p>
          <Button variant="outline" size="md" onClick={() => void library.refetch()}>
            Réessayer
          </Button>
        </Card>
      )}

      {active && (
        <Card className={styles.sessionCard}>
          <div className={styles.sessionTop}>
            <BookCover book={active.book} width={80} className={styles.sessionCover} />
            <div className={styles.sessionInfo}>
              <MonoLabel tone="accent" className={styles.liveLabel}>
                <span className={styles.liveDot} aria-hidden="true" />
                Session ouverte
              </MonoLabel>
              <h2 className={styles.sessionTitle}>{active.book.title}</h2>
              <p className={styles.muted}>
                {joinMeta(active.book.author, plural(active.capturesCount, 'page envoyée', 'pages envoyées'))}
              </p>
            </div>
          </div>
          <Button block icon={<IconCamera />} onClick={() => void navigate(`/sessions/${active.id}`)}>
            Reprendre la session
          </Button>
        </Card>
      )}

      {data && data.books.length === 0 && (
        <Card className={styles.empty}>
          <span className={styles.emptyIcon}>
            <IconBook size={28} />
          </span>
          <p className={styles.emptyTitle}>Bienvenue dans trace.</p>
          <p className={styles.muted}>
            Ajoute le livre que tu lis, photographie les pages qui te marquent : l’IA en garde des notes
            fidèles.
          </p>
        </Card>
      )}

      {data && data.books.length > 0 && (
        <section className={styles.list} aria-labelledby="all-books">
          <MonoLabel id="all-books" className={styles.listLabel}>
            Tous les livres
          </MonoLabel>
          <ul className={styles.books}>
            {data.books.map((book) => (
              <li key={book.id}>
                <Link to={`/books/${book.id}`} className={styles.bookRow}>
                  <BookCover book={book} width={64} />
                  <span className={styles.bookText}>
                    <span className={styles.bookTitle}>{book.title}</span>
                    {book.author && <span className={styles.muted}>{book.author}</span>}
                  </span>
                  <span className={styles.bookCount}>
                    {book.notesCount}
                    <br />
                    {book.notesCount > 1 ? 'notes' : 'note'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data && (
        <button
          type="button"
          className={styles.logout}
          disabled={logout.isPending}
          onClick={() => logout.mutate(undefined, { onSettled: () => void navigate('/login', { replace: true }) })}
        >
          Se déconnecter
        </button>
      )}

      <div className={styles.fabZone}>
        <Button variant="cream" icon={<IconPlus />} className={styles.fab} onClick={() => void navigate('/books/new')}>
          Nouveau livre
        </Button>
      </div>

      <Outlet />
    </main>
  );
}
