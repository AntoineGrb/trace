import { config } from '../config.js';
import { GeminiProvider } from './gemini.js';

/** Les quatre traitements IA, gardés séparés (voir CLAUDE.md). */
export type AiTask = 'extraction' | 'grouping' | 'synthesis' | 'further';

export interface AiProvider {
  readonly name: 'gemini';
  readonly model: string;
  /** Appel avec image. Renvoie le texte JSON brut. */
  extract(input: {
    image: Buffer;
    mimeType: 'image/jpeg' | 'image/png';
    system: string;
    prompt: string;
    jsonSchema: object;
  }): Promise<string>;
  /** Appel texte seul. Renvoie le texte JSON brut. */
  generate(input: { system: string; prompt: string; jsonSchema: object }): Promise<string>;
}

const modelByTask: Record<AiTask, string | undefined> = {
  extraction: config.GEMINI_MODEL_EXTRACTION,
  grouping: config.GEMINI_MODEL_GROUPING,
  synthesis: config.GEMINI_MODEL_SYNTHESIS,
  further: config.GEMINI_MODEL_FURTHER,
};

const cache = new Map<AiTask, AiProvider>();

/**
 * Fournisseur à utiliser pour un traitement. Le modèle peut différer selon le
 * traitement (`GEMINI_MODEL_<TRAITEMENT>`, sinon `GEMINI_MODEL`). Pour ajouter
 * un autre fournisseur, implémenter `AiProvider` et l'aiguiller ici selon
 * `AI_PROVIDER` : le code métier n'a pas à changer.
 */
export function getProvider(task: AiTask): AiProvider {
  let provider = cache.get(task);
  if (!provider) {
    provider = new GeminiProvider({
      apiKey: config.GEMINI_API_KEY,
      model: modelByTask[task] ?? config.GEMINI_MODEL,
    });
    cache.set(task, provider);
  }
  return provider;
}
