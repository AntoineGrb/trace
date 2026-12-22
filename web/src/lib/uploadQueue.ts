import type { CaptureDto } from '@trace/shared';
import { useSyncExternalStore } from 'react';
import { api } from '../api/client';
import { queryClient, queryKeys } from '../api/queryClient';
import { upsertCaptureInCache } from '../api/sessions';

// File d'envoi des photos, au niveau de l'app : elle survit à la navigation
// entre écrans (pas à un rechargement, accepté pour le MVP). Les envois partent
// un par un, dans l'ordre, pour que les positions suivent l'ordre des prises.

export type UploadItem = {
  id: string;
  sessionId: number;
  /** Capture remplacée (« Reprendre »), sinon nouvelle page. */
  retakeCaptureId: number | null;
  status: 'pending' | 'uploading' | 'failed';
  error: string | null;
  createdAt: number;
  /** Export JPEG en cours ou terminé. */
  blob: Promise<Blob>;
};

let items: UploadItem[] = [];
const listeners = new Set<() => void>();
let running = false;
// Pas de crypto.randomUUID : indisponible hors HTTPS (test en dev sur l'IP locale).
let nextId = 1;

function emit(): void {
  for (const listener of listeners) listener();
}

function update(id: string, patch: Partial<UploadItem>): void {
  items = items.map((item) => (item.id === id ? { ...item, ...patch } : item));
  emit();
}

function remove(id: string): void {
  items = items.filter((item) => item.id !== id);
  emit();
}

async function send(item: UploadItem): Promise<void> {
  const blob = await item.blob;
  const form = new FormData();
  form.append('photo', blob, 'page.jpg');
  const path = item.retakeCaptureId ? `/captures/${item.retakeCaptureId}/retake` : `/sessions/${item.sessionId}/captures`;
  const capture = await api<CaptureDto>(path, { method: 'POST', body: form });
  upsertCaptureInCache(queryClient, item.sessionId, capture);
}

async function run(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const item = items.find((candidate) => candidate.status === 'pending');
      if (!item) break;
      update(item.id, { status: 'uploading', error: null });
      try {
        await send(item);
        remove(item.id);
        void queryClient.invalidateQueries({ queryKey: queryKeys.session(item.sessionId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.library });
      } catch (error) {
        update(item.id, { status: 'failed', error: error instanceof Error ? error.message : 'Envoi impossible.' });
      }
    }
  } finally {
    running = false;
  }
}

export const uploadQueue = {
  enqueue(input: { sessionId: number; retakeCaptureId: number | null; blob: Promise<Blob> }): void {
    // Une promesse rejetée non encore attendue ne doit pas remonter en « unhandled ».
    input.blob.catch(() => undefined);
    items = [
      ...items,
      {
        id: `upload-${nextId++}`,
        sessionId: input.sessionId,
        retakeCaptureId: input.retakeCaptureId,
        status: 'pending',
        error: null,
        createdAt: Date.now(),
        blob: input.blob,
      },
    ];
    emit();
    void run();
  },
  retry(id: string): void {
    update(id, { status: 'pending', error: null });
    void run();
  },
  discard(id: string): void {
    remove(id);
  },
  /** Abandonne les envois échoués d'une session (fin de session). */
  discardFailed(sessionId: number): void {
    items = items.filter((item) => !(item.sessionId === sessionId && item.status === 'failed'));
    emit();
  },
};

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Envois en cours ou échoués pour une session. */
export function useUploads(sessionId: number): UploadItem[] {
  const all = useSyncExternalStore(subscribe, () => items);
  return all.filter((item) => item.sessionId === sessionId);
}
