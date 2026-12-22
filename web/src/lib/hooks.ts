import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

/** Valeur recopiée après `delay` ms sans changement (recherche à la frappe). */
export function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Heure courante rafraîchie toutes les `interval` ms tant que `active`. */
export function useNow(active: boolean, interval = 1_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(timer);
  }, [active, interval]);
  return now;
}

const LONG_PRESS_MS = 550;
const MOVE_TOLERANCE = 10;

/** Appui long (ou clic droit) : gestionnaires à étaler sur l'élément. */
export function useLongPress(onLongPress: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);

  const cancel = () => {
    clearTimeout(timer.current);
    start.current = null;
  };

  useEffect(() => cancel, []);

  return {
    onPointerDown(event: ReactPointerEvent) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      // Pas sur les boutons de la carte.
      if ((event.target as HTMLElement).closest('button')) return;
      start.current = { x: event.clientX, y: event.clientY };
      timer.current = setTimeout(() => {
        start.current = null;
        onLongPress();
      }, LONG_PRESS_MS);
    },
    onPointerMove(event: ReactPointerEvent) {
      if (!start.current) return;
      if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > MOVE_TOLERANCE) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu(event: ReactMouseEvent) {
      event.preventDefault();
      cancel();
      onLongPress();
    },
  };
}
