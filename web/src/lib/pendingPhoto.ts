// Photo choisie sur l'écran de session, en attente d'être ouverte par l'éditeur.
// Un simple relais en mémoire : un File ne passe pas par l'URL.

export type PendingPhoto = {
  file: File;
  sessionId: number;
  /** Capture à remplacer (« Reprendre »), sinon nouvelle page. */
  retakeCaptureId: number | null;
};

let pending: PendingPhoto | null = null;

export function setPendingPhoto(photo: PendingPhoto): void {
  pending = photo;
}

/** Récupère la photo en attente pour cette session (une seule fois). */
export function takePendingPhoto(sessionId: number): PendingPhoto | null {
  const photo = pending?.sessionId === sessionId ? pending : null;
  pending = null;
  return photo;
}
