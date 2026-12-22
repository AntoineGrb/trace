import type { ApiErrorBody } from '@trace/shared';

/** Erreur d'API avec son code HTTP, le message français renvoyé par le serveur et le corps complet. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const isUnauthorized = (error: unknown): boolean => error instanceof ApiError && error.status === 401;

type Options = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** Objet envoyé en JSON, ou FormData envoyé tel quel (multipart). */
  body?: unknown;
  signal?: AbortSignal;
};

/** Appel à l'API (toujours sous /api, cookie de session inclus). */
export async function api<T>(path: string, { method = 'GET', body, signal }: Options = {}): Promise<T> {
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined || isForm ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'Serveur injoignable. Vérifie ta connexion (et Tailscale).');
  }

  const text = await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!response.ok) {
    const message = (data as Partial<ApiErrorBody> | undefined)?.error ?? `Erreur ${response.status}.`;
    throw new ApiError(response.status, message, data);
  }
  return data as T;
}
