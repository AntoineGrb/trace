import 'react-image-crop/dist/ReactCrop.css';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ReactCrop, type PercentCrop } from 'react-image-crop';
import { useNavigate, useParams } from 'react-router';
import { useSession } from '../../api/sessions';
import { Button } from '../../components/Button';
import { IconButton } from '../../components/IconButton';
import {
  IconArrowRight,
  IconCamera,
  IconClose,
  IconCrop,
  IconHighlighter,
  IconTrash,
  IconUndo,
} from '../../components/icons';
import { MonoLabel } from '../../components/MonoLabel';
import { Spinner } from '../../components/Spinner';
import { brushFor, drawStrokes, exportEdited, loadWorkingImage, type Rect, type Stroke } from '../../lib/image';
import { takePendingPhoto } from '../../lib/pendingPhoto';
import { uploadQueue, useUploads } from '../../lib/uploadQueue';
import styles from './EditorScreen.module.css';

type Tool = 'highlight' | 'crop';
/** Historique pour « Annuler » : un trait, ou un recadrage (avec le cadre précédent). */
type Action = { type: 'stroke' } | { type: 'crop'; previous: Rect | null };

const FULL_CROP: PercentCrop = { unit: '%', x: 0, y: 0, width: 100, height: 100 };

const toPercent = (rect: Rect, image: { width: number; height: number }): PercentCrop => ({
  unit: '%',
  x: (rect.x / image.width) * 100,
  y: (rect.y / image.height) * 100,
  width: (rect.width / image.width) * 100,
  height: (rect.height / image.height) * 100,
});

const fromPercent = (crop: PercentCrop, image: { width: number; height: number }): Rect => ({
  x: Math.round((crop.x / 100) * image.width),
  y: Math.round((crop.y / 100) * image.height),
  width: Math.round((crop.width / 100) * image.width),
  height: Math.round((crop.height / 100) * image.height),
});

/** Écran 4 — Recadrer et surligner, puis envoyer. */
export function EditorScreen() {
  const sessionId = Number(useParams().id);
  const navigate = useNavigate();
  const session = useSession(sessionId);
  const uploads = useUploads(sessionId);

  const inputRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const baseHostRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);

  const [retakeCaptureId, setRetakeCaptureId] = useState<number | null>(null);
  const [image, setImage] = useState<HTMLCanvasElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [crop, setCrop] = useState<Rect | null>(null);
  const [cropDraft, setCropDraft] = useState<PercentCrop>(FULL_CROP);
  const [history, setHistory] = useState<Action[]>([]);
  const [tool, setTool] = useState<Tool>('highlight');
  const [area, setArea] = useState({ width: 0, height: 0 });

  const drawing = useRef<{ pointerId: number; stroke: Stroke } | null>(null);
  const cropBeforeDrag = useRef<Rect | null>(null);
  const loadToken = useRef(0);
  const frame = useRef(0);

  const backToSession = useCallback(
    () => void navigate(`/sessions/${sessionId}`, { replace: true }),
    [navigate, sessionId],
  );

  // --- Chargement de la photo ------------------------------------------------

  const load = useCallback(async (file: File) => {
    const token = ++loadToken.current;
    setLoading(true);
    setLoadError(null);
    try {
      const working = await loadWorkingImage(file);
      if (token !== loadToken.current) return;
      setImage(working);
      setStrokes([]);
      setCrop(null);
      setCropDraft(FULL_CROP);
      setHistory([]);
      setTool('highlight');
    } catch {
      if (token === loadToken.current) setLoadError('Impossible d’ouvrir cette photo. Reprends-la.');
    } finally {
      if (token === loadToken.current) setLoading(false);
    }
  }, []);

  // Photo choisie sur l'écran de session.
  useEffect(() => {
    const pending = takePendingPhoto(sessionId);
    if (pending) {
      setRetakeCaptureId(pending.retakeCaptureId);
      void load(pending.file);
    }
  }, [sessionId, load]);

  // Appareil fermé sans photo alors qu'aucune image n'est ouverte : retour à la session.
  const hasImage = image !== null;
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    const onCancel = () => {
      if (!hasImage) backToSession();
    };
    input.addEventListener('cancel', onCancel);
    return () => input.removeEventListener('cancel', onCancel);
  }, [hasImage, backToSession]);

  // --- Mise en page : l'image tient dans la zone disponible --------------------

  useLayoutEffect(() => {
    const element = areaRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setArea({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const scale = image ? Math.min(area.width / image.width, area.height / image.height) : 0;
  const stageWidth = image ? Math.floor(image.width * scale) : 0;
  const stageHeight = image ? Math.floor(image.height * scale) : 0;

  // L'image de travail elle-même est affichée (pas de copie).
  useLayoutEffect(() => {
    const host = baseHostRef.current;
    if (!host) return;
    host.replaceChildren(...(image ? [image] : []));
  }, [image, stageWidth]);

  // --- Surligneur ----------------------------------------------------------------

  const redraw = useCallback(() => {
    const canvas = overlayRef.current;
    if (!canvas || !image) return;
    if (canvas.width !== image.width || canvas.height !== image.height) {
      canvas.width = image.width;
      canvas.height = image.height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const current = drawing.current ? [drawing.current.stroke] : [];
    drawStrokes(ctx, [...strokes, ...current], brushFor(image));
  }, [image, strokes]);

  useLayoutEffect(redraw, [redraw, stageWidth]);

  const toImagePoint = (event: { clientX: number; clientY: number }) => {
    const canvas = overlayRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (tool !== 'highlight' || !image || drawing.current) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointeur déjà relâché : le trait continue sans capture.
    }
    drawing.current = { pointerId: event.pointerId, stroke: [toImagePoint(event)] };
    redraw();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const current = drawing.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const native = event.nativeEvent;
    const events = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [native];
    for (const e of events.length > 0 ? events : [native]) current.stroke.push(toImagePoint(e));
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(redraw);
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const current = drawing.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drawing.current = null;
    setStrokes((previous) => [...previous, current.stroke]);
    setHistory((previous) => [...previous, { type: 'stroke' }]);
  };

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // --- Outils ----------------------------------------------------------------------

  const selectTool = (next: Tool) => {
    if (next === 'crop' && image) setCropDraft(crop ? toPercent(crop, image) : FULL_CROP);
    setTool(next);
  };

  const commitCrop = (percent: PercentCrop) => {
    if (!image || percent.width < 2 || percent.height < 2) return;
    const next = fromPercent(percent, image);
    const previous = cropBeforeDrag.current;
    setCrop(next);
    setHistory((h) => [...h, { type: 'crop', previous }]);
  };

  const undo = () => {
    const last = history.at(-1);
    if (!last) return;
    setHistory(history.slice(0, -1));
    if (last.type === 'stroke') {
      setStrokes((previous) => previous.slice(0, -1));
    } else {
      setCrop(last.previous);
      if (image) setCropDraft(last.previous ? toPercent(last.previous, image) : FULL_CROP);
    }
  };

  const clearHighlight = () => {
    setStrokes([]);
    setHistory((h) => h.filter((action) => action.type !== 'stroke'));
  };

  // --- Envoi -------------------------------------------------------------------------

  const send = (next: boolean) => {
    if (!image) return;
    // Point critique : l'appareil photo doit s'ouvrir dans le geste de l'utilisateur,
    // donc AVANT tout traitement asynchrone (sinon le navigateur le bloque).
    if (next) inputRef.current?.click();

    uploadQueue.enqueue({ sessionId, retakeCaptureId, blob: exportEdited({ image, strokes, crop }) });

    if (next) {
      loadToken.current++;
      setImage(null);
      setStrokes([]);
      setCrop(null);
      setHistory([]);
      setRetakeCaptureId(null);
      setTool('highlight');
    } else {
      backToSession();
    }
  };

  // --- Rendu ----------------------------------------------------------------------------

  const captures = session.data?.captures ?? [];
  const retaken = retakeCaptureId ? captures.find((c) => c.id === retakeCaptureId) : undefined;
  const pageNumber = retaken?.position ?? captures.length + uploads.filter((u) => !u.retakeCaptureId).length + 1;

  const cropPercent = crop && image ? toPercent(crop, image) : null;

  return (
    <main className={styles.editor}>
      <header className={styles.header}>
        <IconButton label="Abandonner cette photo" onClick={backToSession}>
          <IconClose />
        </IconButton>
        <div className={styles.headerText}>
          <h1 className={styles.title}>{retakeCaptureId ? 'Reprends la page' : 'Surligne le passage'}</h1>
          <MonoLabel>Page {pageNumber} · facultatif</MonoLabel>
        </div>
        <IconButton label="Reprendre la photo" onClick={() => inputRef.current?.click()}>
          <IconCamera />
        </IconButton>
      </header>

      <div ref={areaRef} className={styles.area}>
        {image && !loading && (
          <ReactCrop
            className={styles.cropper}
            crop={tool === 'crop' ? cropDraft : undefined}
            disabled={tool !== 'crop'}
            keepSelection
            ruleOfThirds={false}
            onDragStart={() => (cropBeforeDrag.current = crop)}
            onChange={(_pixels, percent) => setCropDraft(percent)}
            onComplete={(_pixels, percent) => commitCrop(percent)}
            ariaLabels={{
              cropArea: 'Zone recadrée',
              nwDragHandle: 'Coin haut gauche',
              nDragHandle: 'Bord haut',
              neDragHandle: 'Coin haut droit',
              eDragHandle: 'Bord droit',
              seDragHandle: 'Coin bas droit',
              sDragHandle: 'Bord bas',
              swDragHandle: 'Coin bas gauche',
              wDragHandle: 'Bord gauche',
            }}
          >
            <div className={styles.stage} style={{ width: stageWidth, height: stageHeight }}>
              <div ref={baseHostRef} className={styles.base} />
              <canvas
                ref={overlayRef}
                className={styles.highlight}
                style={{ touchAction: tool === 'highlight' ? 'none' : 'auto' }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
              />
              {tool !== 'crop' && cropPercent && (
                <div
                  className={styles.cropMask}
                  style={{
                    left: `${cropPercent.x}%`,
                    top: `${cropPercent.y}%`,
                    width: `${cropPercent.width}%`,
                    height: `${cropPercent.height}%`,
                  }}
                  aria-hidden="true"
                />
              )}
            </div>
          </ReactCrop>
        )}

        {loading && <Spinner size={32} label="Ouverture de la photo" />}

        {!image && !loading && (
          <div className={styles.waiting}>
            {loadError ? (
              <p className={styles.error}>{loadError}</p>
            ) : (
              <p className={styles.waitingText}>
                {uploads.length > 0 ? 'Page envoyée. Photographie la suivante.' : 'Photographie une page.'}
              </p>
            )}
            <Button icon={<IconCamera />} onClick={() => inputRef.current?.click()}>
              Photographier
            </Button>
            <Button variant="outline" size="md" onClick={backToSession}>
              Retour à la session
            </Button>
          </div>
        )}
      </div>

      <div className={styles.tools} aria-hidden={!image}>
        <div className={styles.toolbar} role="toolbar" aria-label="Outils">
          <button
            type="button"
            className={[styles.tool, tool === 'highlight' && styles.toolActive].filter(Boolean).join(' ')}
            aria-label="Surligner"
            aria-pressed={tool === 'highlight'}
            disabled={!image}
            onClick={() => selectTool('highlight')}
          >
            <IconHighlighter />
          </button>
          <button
            type="button"
            className={[styles.tool, tool === 'crop' && styles.toolActive].filter(Boolean).join(' ')}
            aria-label="Recadrer"
            aria-pressed={tool === 'crop'}
            disabled={!image}
            onClick={() => selectTool('crop')}
          >
            <IconCrop />
          </button>
          <span className={styles.separator} aria-hidden="true" />
          <button type="button" className={styles.tool} aria-label="Annuler" disabled={history.length === 0} onClick={undo}>
            <IconUndo />
          </button>
          <button
            type="button"
            className={styles.tool}
            aria-label="Effacer le surlignage"
            disabled={strokes.length === 0}
            onClick={clearHighlight}
          >
            <IconTrash />
          </button>
        </div>
        <p className={styles.hint}>
          {tool === 'crop'
            ? 'Ajuste le cadre sur la zone utile de la page'
            : 'Sans surlignage, l’IA repère seule les passages clés'}
        </p>
      </div>

      <footer className={styles.footer}>
        {retakeCaptureId ? (
          <Button block disabled={!image} onClick={() => send(false)}>
            Envoyer
          </Button>
        ) : (
          <>
            <Button variant="outline" disabled={!image} onClick={() => send(false)}>
              Envoyer
            </Button>
            <Button className={styles.next} disabled={!image} onClick={() => send(true)}>
              Envoyer, page suivante
              <IconArrowRight />
            </Button>
          </>
        )}
      </footer>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void load(file);
        }}
      />
    </main>
  );
}
