import { useNavigate } from 'react-router';
import { useLogout } from '../../api/auth';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { IconButton } from '../../components/IconButton';
import { IconBook, IconSearch } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import styles from './LibraryScreen.module.css';

/** Écran 1 — version provisoire de la phase 0 (page protégée). */
export function LibraryScreen() {
  const navigate = useNavigate();
  const logout = useLogout();

  return (
    <main className="page">
      <header className={styles.header}>
        <div>
          <MonoLabel>0 livre · 0 note</MonoLabel>
          <h1 className={styles.title}>
            Ma
            <br />
            <span className={styles.titleMark}>bibliothèque</span>
          </h1>
        </div>
        <IconButton label="Rechercher" disabled>
          <IconSearch />
        </IconButton>
      </header>

      <Card className={styles.empty}>
        <span className={styles.emptyIcon}>
          <IconBook size={28} />
        </span>
        <p className={styles.emptyTitle}>Bienvenue dans trace.</p>
        <p className={styles.emptyText}>
          L’ajout de livres et les sessions de lecture arrivent avec la phase 1.
        </p>
      </Card>

      <Button
        variant="outline"
        size="md"
        className={styles.logout}
        loading={logout.isPending}
        onClick={() => logout.mutate(undefined, { onSettled: () => void navigate('/login', { replace: true }) })}
      >
        Se déconnecter
      </Button>
    </main>
  );
}
