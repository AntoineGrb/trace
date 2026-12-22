import { Navigate, Outlet } from 'react-router';
import { useMe } from '../../api/auth';
import { isUnauthorized } from '../../api/client';
import { Button } from '../../components/Button';
import { Spinner } from '../../components/Spinner';
import styles from './auth.module.css';

/** Garde des routes protégées : connexion requise. */
export function RequireAuth() {
  const me = useMe();

  if (me.isPending) {
    return (
      <div className={styles.center}>
        <Spinner size={32} label="Chargement" />
      </div>
    );
  }
  if (me.isError) {
    if (isUnauthorized(me.error)) return <Navigate to="/login" replace />;
    return (
      <div className={styles.center}>
        <p className={styles.error}>{me.error.message}</p>
        <Button variant="outline" size="md" onClick={() => void me.refetch()}>
          Réessayer
        </Button>
      </div>
    );
  }
  return <Outlet />;
}
