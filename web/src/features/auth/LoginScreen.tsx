import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useLogin, useMe } from '../../api/auth';
import { Button } from '../../components/Button';
import { MonoLabel } from '../../components/MonoLabel';
import styles from './auth.module.css';

export function LoginScreen() {
  const navigate = useNavigate();
  const me = useMe();
  const login = useLogin();
  const [password, setPassword] = useState('');

  if (me.isSuccess) return <Navigate to="/" replace />;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!password) return;
    login.mutate({ password }, { onSuccess: () => void navigate('/', { replace: true }) });
  };

  return (
    <main className={`page ${styles.login}`}>
      <div className={styles.brand}>
        <MonoLabel>Notes de lecture</MonoLabel>
        <h1 className={styles.title}>
          <span className={styles.titleMark}>trace</span>
        </h1>
      </div>

      <form className={styles.form} onSubmit={onSubmit}>
        <label className={styles.field}>
          <MonoLabel>Mot de passe</MonoLabel>
          <input
            className={styles.input}
            type="password"
            name="password"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={login.isError}
          />
        </label>
        {login.isError && (
          <p className={styles.error} role="alert">
            {login.error.message}
          </p>
        )}
        <Button type="submit" block loading={login.isPending} disabled={!password}>
          Entrer
        </Button>
      </form>
    </main>
  );
}
