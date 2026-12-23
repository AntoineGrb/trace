import { config } from '../config.js';
import { GeminiProvider, type ThinkingLevel } from './gemini.js';

/** Les traitements IA, gardés séparés (voir CLAUDE.md). */
export type AiTask = 'extraction' | 'grouping' | 'analysis' | 'keyIdeas' | 'synthesis' | 'further';

/** Source web consultée par le modèle (recherche Google). */
export type AiSource = { title: string; uri: string };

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
  /**
   * Recherche documentaire : appel texte avec la recherche Google, réponse en
   * texte libre, avec les sources web consultées (vide si le modèle n'a pas cherché).
   */
  research(input: { system: string; prompt: string }): Promise<{ text: string; sources: AiSource[] }>;
}

const settingsByTask: Record<AiTask, { model: string | undefined; thinking: ThinkingLevel | undefined }> = {
  extraction: { model: config.GEMINI_MODEL_EXTRACTION, thinking: config.GEMINI_THINKING_EXTRACTION },
  grouping: { model: config.GEMINI_MODEL_GROUPING, thinking: config.GEMINI_THINKING_GROUPING },
  analysis: { model: config.GEMINI_MODEL_ANALYSIS, thinking: config.GEMINI_THINKING_ANALYSIS },
  keyIdeas: { model: config.GEMINI_MODEL_KEY_IDEAS, thinking: config.GEMINI_THINKING_KEY_IDEAS },
  synthesis: { model: config.GEMINI_MODEL_SYNTHESIS, thinking: config.GEMINI_THINKING_SYNTHESIS },
  further: { model: config.GEMINI_MODEL_FURTHER, thinking: config.GEMINI_THINKING_FURTHER },
};

const cache = new Map<AiTask, AiProvider>();

/**
 * Fournisseur à utiliser pour un traitement. Le modèle et le niveau de réflexion
 * peuvent différer selon le traitement (`GEMINI_MODEL_<TRAITEMENT>`, sinon
 * `GEMINI_MODEL` ; `GEMINI_THINKING_<TRAITEMENT>`, sinon `GEMINI_THINKING`, sinon
 * le défaut du modèle). Pour ajouter un autre fournisseur, implémenter
 * `AiProvider` et l'aiguiller ici selon `AI_PROVIDER` : le code métier n'a pas à changer.
 */
export function getProvider(task: AiTask): AiProvider {
  let provider = cache.get(task);
  if (!provider) {
    const settings = settingsByTask[task];
    provider = new GeminiProvider({
      apiKey: config.GEMINI_API_KEY,
      model: settings.model ?? config.GEMINI_MODEL,
      thinking: settings.thinking ?? config.GEMINI_THINKING,
    });
    cache.set(task, provider);
  }
  return provider;
}
