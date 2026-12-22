import { z } from 'zod';

// Types des requêtes et réponses de l'API, partagés entre le serveur et le front.

/** Corps d'erreur renvoyé par toutes les routes en échec. */
export type ApiErrorBody = { error: string };

export type HealthResponse = { ok: true };

export const loginBodySchema = z.object({
  password: z.string().min(1, 'Mot de passe requis.').max(512),
});
export type LoginBody = z.infer<typeof loginBodySchema>;

export type AuthResponse = { ok: true };
