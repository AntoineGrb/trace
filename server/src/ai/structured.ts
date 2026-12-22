import { z } from 'zod';

/** Sortie IA invalide après la relance. */
export class AiOutputError extends Error {
  constructor(
    message: string,
    readonly raw: string | undefined,
  ) {
    super(message);
    this.name = 'AiOutputError';
  }
}

/** Schéma JSON envoyé au modèle, généré depuis le schéma Zod partagé. */
export function toJsonSchema(schema: z.ZodType): object {
  const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(schema) as Record<string, unknown>;
  return jsonSchema;
}

function parseJson(raw: string): unknown {
  // Certains modèles entourent malgré tout le JSON d'un bloc ```json.
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  return JSON.parse(cleaned);
}

function describeFailure(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues
      .slice(0, 10)
      .map((issue) => `${issue.path.join('.') || '(racine)'} : ${issue.message}`)
      .join(' ; ');
  }
  return error instanceof Error ? error.message : String(error);
}

function tryParse<T>(raw: string, schema: z.ZodType<T>): { ok: true; data: T } | { ok: false; reason: string } {
  try {
    const result = schema.safeParse(parseJson(raw));
    return result.success ? { ok: true, data: result.data } : { ok: false, reason: describeFailure(result.error) };
  } catch (error) {
    return { ok: false, reason: `JSON illisible (${describeFailure(error)})` };
  }
}

/**
 * Appel IA → JSON.parse → validation Zod. En cas d'échec, **une seule** relance
 * en ajoutant au prompt la raison du rejet ; au second échec, `AiOutputError`.
 *
 * `call` reçoit `retryHint` (undefined au premier essai) à ajouter au prompt.
 * Les erreurs réseau / 429 / 5xx sont relancées par le SDK, pas ici.
 * `validate` permet des contrôles métier en plus du schéma (ex. ids existants) :
 * elle renvoie un message d'erreur, ou null si tout va bien.
 */
export async function runStructured<T>(options: {
  schema: z.ZodType<T>;
  call: (retryHint: string | undefined) => Promise<string>;
  validate?: (data: T) => string | null;
}): Promise<T> {
  let retryHint: string | undefined;
  let raw: string | undefined;

  for (let attempt = 1; attempt <= 2; attempt++) {
    raw = await options.call(retryHint);
    const parsed = tryParse(raw, options.schema);
    const reason = parsed.ok ? options.validate?.(parsed.data) ?? null : parsed.reason;
    if (parsed.ok && reason === null) return parsed.data;

    retryHint =
      `\n\nTa réponse précédente a été rejetée : ${reason}.\n` +
      'Renvoie une réponse complète, en JSON strictement conforme au schéma demandé.';
    if (attempt === 2) throw new AiOutputError(`Réponse de l'IA invalide : ${reason}`, raw);
  }
  // Inatteignable : la boucle renvoie ou lève.
  throw new AiOutputError("Réponse de l'IA invalide.", raw);
}
