import type { z } from 'zod';

/** Erreur HTTP au message lisible (en français), renvoyée telle quelle par le gestionnaire d'erreurs. */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const notFound = (what = 'Élément'): HttpError => new HttpError(404, `${what} introuvable.`);

/** Identifiant d'URL (`:id`) : entier strictement positif, sinon 404. */
export function parseId(params: unknown, key = 'id'): number {
  const raw = (params as Record<string, unknown> | undefined)?.[key];
  const id = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(404, 'Introuvable.');
  return id;
}

/** Valide un corps de requête ; 400 avec le premier message d'erreur sinon. */
export function parseBody<S extends z.ZodType>(schema: S, body: unknown): z.output<S> {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    const message = issue && !issue.message.startsWith('Invalid') ? issue.message : 'Requête invalide.';
    throw new HttpError(400, message);
  }
  return result.data;
}
