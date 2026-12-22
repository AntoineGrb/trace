import type { CaptureDto } from '@trace/shared';
import { Button } from '../../components/Button';
import { IconAlert, IconCamera, IconCheck, IconLoader, IconRetry } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { formatAgo } from '../../lib/format';
import { useLongPress } from '../../lib/hooks';
import type { UploadItem } from '../../lib/uploadQueue';
import styles from './CaptureCard.module.css';

/** Constante de temps de la barre de progression simulée (lecture ≈ 5 à 15 s). */
const PROGRESS_TAU_MS = 9_000;

type ThumbVariant = 'ready' | 'busy' | 'error' | 'sending';

/** Icône de page stylisée (les photos ne sont pas gardées : pas de vraie miniature). */
function PageThumb({ variant }: { variant: ThumbVariant }) {
  return (
    <span className={`${styles.thumb} ${styles[`thumb_${variant}`]}`} aria-hidden="true">
      <span className={styles.line} />
      {variant === 'ready' && <span className={styles.mark} />}
      {variant === 'busy' && (
        <>
          <span className={styles.mark} />
          <span className={`${styles.mark} ${styles.markShort}`} />
        </>
      )}
      {variant !== 'busy' && <span className={`${styles.line} ${styles.lineShort}`} />}
    </span>
  );
}

type Props = {
  capture: CaptureDto | null;
  /** Envoi local en cours ou échoué (nouvelle page, ou « Reprendre » de cette capture). */
  upload: UploadItem | null;
  /** Heure courante corrigée du décalage avec le serveur. */
  serverNow: number;
  /** Actions de relance permises (session active, ou consolidation pas commencée). */
  canRetry: boolean;
  onRetake: () => void;
  onRetryAi: () => void;
  retryingAi: boolean;
  onRetryUpload: () => void;
  onLongPress: () => void;
};

export function CaptureCard({
  capture,
  upload,
  serverNow,
  canRetry,
  onRetake,
  onRetryAi,
  retryingAi,
  onRetryUpload,
  onLongPress,
}: Props) {
  const longPress = useLongPress(onLongPress);

  // 1. Envoi local (nouvelle page ou photo reprise).
  if (upload) {
    const failed = upload.status === 'failed';
    return (
      <article className={[styles.card, failed && styles.cardError].filter(Boolean).join(' ')} {...longPress}>
        <PageThumb variant={failed ? 'error' : 'sending'} />
        <div className={styles.body}>
          {failed ? (
            <>
              <MonoLabel tone="danger" className={styles.status}>
                <IconAlert size={18} /> Envoi échoué
              </MonoLabel>
              <p className={styles.message}>{upload.error}</p>
              <div className={styles.actions}>
                <Button variant="cream" size="md" icon={<IconRetry size={18} />} onClick={onRetryUpload}>
                  Réessayer
                </Button>
              </div>
            </>
          ) : (
            <>
              <MonoLabel className={styles.status}>
                <IconLoader size={18} className={styles.spin} /> Envoi…
              </MonoLabel>
              <div className={styles.progress}>
                <span className={styles.progressIndeterminate} />
              </div>
            </>
          )}
        </div>
      </article>
    );
  }
  if (!capture) return null;

  // 2. L'IA lit la page.
  if (capture.status === 'uploaded' || capture.status === 'processing') {
    const elapsed = Math.max(0, serverNow - capture.createdAt);
    const progress = Math.min(0.95, 0.04 + (1 - Math.exp(-elapsed / PROGRESS_TAU_MS)));
    return (
      <article className={styles.card} {...longPress}>
        <PageThumb variant="busy" />
        <div className={styles.body}>
          <MonoLabel tone="busy" className={styles.status}>
            <IconLoader size={18} className={styles.spin} /> Lecture par l’IA…
          </MonoLabel>
          <div
            className={styles.progress}
            role="progressbar"
            aria-label="Lecture par l’IA"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <span className={styles.progressBar} style={{ transform: `scaleX(${progress})` }} />
          </div>
          <p className={styles.muted}>Envoyée {formatAgo(elapsed)}</p>
        </div>
      </article>
    );
  }

  // 3. Erreur : peu lisible ou technique.
  if (capture.status === 'error') {
    return (
      <article className={`${styles.card} ${styles.cardError}`} {...longPress}>
        <PageThumb variant="error" />
        <div className={styles.body}>
          <MonoLabel tone="danger" className={styles.status}>
            <IconAlert size={18} /> {capture.errorKind === 'illegible' ? 'Peu lisible' : 'Erreur'}
          </MonoLabel>
          {capture.error && <p className={styles.message}>{capture.error}</p>}
          {canRetry && capture.kind === 'photo' && (
            <div className={styles.actions}>
              <Button variant="cream" size="md" icon={<IconCamera size={18} />} onClick={onRetake}>
                Reprendre
              </Button>
              {capture.hasImage && (
                <Button variant="outline" size="md" loading={retryingAi} onClick={onRetryAi}>
                  Relancer l’IA
                </Button>
              )}
            </div>
          )}
        </div>
      </article>
    );
  }

  // 4. Prête.
  return (
    <article className={styles.card} {...longPress}>
      <PageThumb variant="ready" />
      <div className={styles.body}>
        <MonoLabel tone="ok" className={styles.status}>
          <IconCheck size={18} /> Prête{capture.page !== null && ` · p. ${capture.page}`}
        </MonoLabel>
        {capture.excerpt && <p className={styles.excerpt}>« {capture.excerpt} »</p>}
        {(capture.partial || capture.passagesCount > 1) && (
          <p className={styles.meta}>
            {capture.passagesCount > 1 && `${capture.passagesCount} passages`}
            {capture.partial && capture.passagesCount > 1 && ' · '}
            {capture.partial && 'partiellement lisible'}
          </p>
        )}
      </div>
    </article>
  );
}
