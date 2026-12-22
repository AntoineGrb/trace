import type { CaptureDto } from '@trace/shared';
import { useRef, useState, type ChangeEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useDeleteCapture, useEndSession, useRetryCapture, useSession } from '../../api/sessions';
import { Button } from '../../components/Button';
import { ConfirmSheet } from '../../components/ConfirmSheet';
import { IconButton } from '../../components/IconButton';
import { IconArrowRight, IconBack, IconCamera, IconText } from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { Spinner } from '../../components/Spinner';
import { formatClock, pad2, plural } from '../../lib/format';
import { useNow } from '../../lib/hooks';
import { setPendingPhoto } from '../../lib/pendingPhoto';
import { uploadQueue, useUploads, type UploadItem } from '../../lib/uploadQueue';
import { CaptureCard } from './CaptureCard';
import styles from './SessionScreen.module.css';
import { TextSheet } from './TextSheet';

type CardModel = { key: string; capture: CaptureDto | null; upload: UploadItem | null };

/** Écran 3 — Session de lecture. */
export function SessionScreen() {
  const sessionId = Number(useParams().id);
  const navigate = useNavigate();
  const session = useSession(sessionId);
  const uploads = useUploads(sessionId);
  const retryCapture = useRetryCapture(sessionId);
  const deleteCapture = useDeleteCapture(sessionId);
  const endSession = useEndSession();

  const fileInput = useRef<HTMLInputElement>(null);
  const retakeTarget = useRef<number | null>(null);
  const [textOpen, setTextOpen] = useState(false);
  const [toDelete, setToDelete] = useState<CardModel | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const data = session.data;
  const captures = data?.captures ?? [];
  const hasPending = captures.some((c) => c.status === 'uploaded' || c.status === 'processing');
  const now = useNow(hasPending || uploads.length > 0);
  // Heure du serveur estimée, pour « Envoyée il y a N s » malgré le décalage d'horloge.
  const skew = data ? data.serverNow - session.dataUpdatedAt : 0;
  const serverNow = now + skew;

  // --- Appareil photo -------------------------------------------------------

  /** Ouvre l'appareil (geste utilisateur requis : appelé directement dans le clic). */
  const openCamera = (captureId: number | null) => {
    retakeTarget.current = captureId;
    fileInput.current?.click();
  };

  const onPhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPendingPhoto({ file, sessionId, retakeCaptureId: retakeTarget.current });
    void navigate(`/sessions/${sessionId}/edit`);
  };

  if (session.isPending) {
    return (
      <main className={`page ${styles.center}`}>
        <Spinner size={28} label="Chargement" />
      </main>
    );
  }
  if (session.isError || !data) {
    return (
      <main className={`page ${styles.center}`}>
        <p className={styles.error}>{session.error?.message ?? 'Session introuvable.'}</p>
        <Button variant="outline" size="md" onClick={() => void navigate('/')}>
          Retour à la bibliothèque
        </Button>
      </main>
    );
  }

  const isActive = data.status === 'active';
  const canRetry = isActive || (data.status === 'consolidating' && data.consolidationStep === 'notes');

  // --- Cartes : captures du serveur + envois locaux --------------------------

  const retakeUploads = new Map(uploads.filter((u) => u.retakeCaptureId).map((u) => [u.retakeCaptureId, u]));
  const cards: CardModel[] = [
    ...captures.map((capture) => ({
      key: `c${capture.id}`,
      capture,
      upload: retakeUploads.get(capture.id) ?? null,
    })),
    ...uploads.filter((u) => !u.retakeCaptureId).map((upload) => ({ key: upload.id, capture: null, upload })),
  ];

  const uploading = uploads.some((u) => u.status !== 'failed');
  const failedUploads = uploads.filter((u) => u.status === 'failed').length;
  const ignored = captures.filter((c) => c.status === 'error').length + failedUploads;

  // --- Fin de session ----------------------------------------------------------

  const end = () => {
    endSession.mutate(sessionId, {
      onSuccess: ({ deleted }) => {
        uploadQueue.discardFailed(sessionId);
        // L'écran 5 (fin de session) arrive à la phase 2 : en attendant, la fiche du livre.
        void navigate(deleted ? '/' : `/books/${data.book.id}`, { replace: true });
      },
    });
  };

  const requestEnd = () => {
    if (ignored > 0) setConfirmEnd(true);
    else end();
  };

  const confirmDelete = () => {
    if (!toDelete) return;
    if (toDelete.upload && !toDelete.capture) {
      uploadQueue.discard(toDelete.upload.id);
      setToDelete(null);
      return;
    }
    if (toDelete.capture) {
      deleteCapture.mutate(toDelete.capture.id, { onSuccess: () => setToDelete(null) });
    }
  };

  return (
    <main className={`page ${styles.page}`}>
      <header className={styles.header}>
        <IconButton label="Retour à la bibliothèque" onClick={() => void navigate('/')}>
          <IconBack />
        </IconButton>
        <div className={styles.headerText}>
          <MonoLabel tone="accent" className={styles.sessionLabel}>
            {isActive && <span className={styles.liveDot} aria-hidden="true" />}
            Session {pad2(data.number)} · {formatClock(data.startedAt)}
          </MonoLabel>
          <h1 className={styles.title}>{data.book.title}</h1>
        </div>
      </header>

      {isActive ? (
        <div className={styles.tiles}>
          <button type="button" className={`${styles.tile} ${styles.tilePhoto}`} onClick={() => openCamera(null)}>
            <IconCamera size={34} />
            <span className={styles.tileLabel}>
              Photographier
              <br />
              une page
            </span>
          </button>
          <button type="button" className={`${styles.tile} ${styles.tileText}`} onClick={() => setTextOpen(true)}>
            <IconText size={34} />
            <span className={styles.tileSmallLabel}>Texte</span>
          </button>
        </div>
      ) : (
        <p className={styles.closedNote}>
          Session terminée{data.status === 'consolidating' ? ' : les notes seront rédigées à partir de ces pages.' : '.'}
        </p>
      )}

      <div className={styles.listHeader}>
        <MonoLabel>Pages de cette session · {cards.length}</MonoLabel>
        {(hasPending || uploading) && <span className={styles.aiHint}>L’IA lit en arrière-plan</span>}
      </div>

      {cards.length === 0 ? (
        <p className={styles.empty}>
          Photographie une page qui te marque. Tu peux enchaîner les photos : l’IA les lit pendant que tu continues.
        </p>
      ) : (
        <ul className={styles.cards}>
          {cards.map((card) => (
            <li key={card.key}>
              <CaptureCard
                capture={card.capture}
                upload={card.upload}
                serverNow={serverNow}
                canRetry={canRetry}
                onRetake={() => openCamera(card.capture?.id ?? null)}
                onRetryAi={() => card.capture && retryCapture.mutate(card.capture.id)}
                retryingAi={retryCapture.isPending && retryCapture.variables === card.capture?.id}
                onRetryUpload={() => card.upload && uploadQueue.retry(card.upload.id)}
                onLongPress={() => {
                  if (isActive) setToDelete(card);
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {retryCapture.isError && <p className={styles.error}>{retryCapture.error.message}</p>}

      <div className={styles.footer}>
        {isActive ? (
          <Button variant="cream" block loading={endSession.isPending} disabled={uploading} onClick={requestEnd}>
            {uploading ? 'Envoi en cours…' : 'Terminer la session'}
            {!uploading && <IconArrowRight />}
          </Button>
        ) : (
          <Button variant="cream" block onClick={() => void navigate(`/books/${data.book.id}`)}>
            Voir le livre
            <IconArrowRight />
          </Button>
        )}
        {endSession.isError && !confirmEnd && <p className={styles.error}>{endSession.error.message}</p>}
      </div>

      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={onPhoto}
      />

      <TextSheet sessionId={sessionId} open={textOpen} onClose={() => setTextOpen(false)} />

      <ConfirmSheet
        open={toDelete !== null}
        title="Supprimer cette page ?"
        confirmLabel="Supprimer"
        danger
        loading={deleteCapture.isPending}
        error={deleteCapture.error?.message ?? null}
        onConfirm={confirmDelete}
        onCancel={() => {
          deleteCapture.reset();
          setToDelete(null);
        }}
      >
        Les passages extraits de cette page ne seront pas gardés.
      </ConfirmSheet>

      <ConfirmSheet
        open={confirmEnd}
        title="Terminer la session ?"
        confirmLabel="Terminer quand même"
        loading={endSession.isPending}
        error={endSession.error?.message ?? null}
        onConfirm={end}
        onCancel={() => setConfirmEnd(false)}
      >
        {plural(ignored, 'page n’a', 'pages n’ont')} pas pu être {ignored > 1 ? 'lues' : 'lue'} et{' '}
        {ignored > 1 ? 'seront ignorées' : 'sera ignorée'}. Terminer quand même ?
      </ConfirmSheet>
    </main>
  );
}
