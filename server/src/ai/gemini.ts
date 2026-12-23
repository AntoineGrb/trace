import {
  GoogleGenAI,
  ThinkingLevel as GeminiThinkingLevel,
  type GenerateContentConfig,
  type GenerateContentResponse,
  type Part,
} from '@google/genai';
import type { AiProvider, AiSource } from './provider.js';

export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

const THINKING_LEVELS: Record<ThinkingLevel, GeminiThinkingLevel> = {
  minimal: GeminiThinkingLevel.MINIMAL,
  low: GeminiThinkingLevel.LOW,
  medium: GeminiThinkingLevel.MEDIUM,
  high: GeminiThinkingLevel.HIGH,
};

const REQUEST_TIMEOUT_MS = 120_000;

/** Implémentation Gemini (Google AI Studio) : sortie structurée JSON, ou texte libre avec recherche Google. */
export class GeminiProvider implements AiProvider {
  readonly name = 'gemini' as const;
  readonly model: string;
  private readonly thinking: ThinkingLevel | undefined;
  private readonly client: GoogleGenAI;

  constructor(options: { apiKey: string; model: string; thinking?: ThinkingLevel }) {
    this.model = options.model;
    this.thinking = options.thinking;
    this.client = new GoogleGenAI({
      apiKey: options.apiKey,
      httpOptions: {
        timeout: REQUEST_TIMEOUT_MS,
        // Relances intégrées du SDK sur les erreurs réseau, 429 et 5xx.
        retryOptions: { attempts: 4, initialDelay: 2, maxDelay: 30 },
      },
    });
  }

  async extract(input: Parameters<AiProvider['extract']>[0]): Promise<string> {
    const response = await this.call(input.system, [
      { inlineData: { mimeType: input.mimeType, data: input.image.toString('base64') } },
      { text: input.prompt },
    ], { responseMimeType: 'application/json', responseJsonSchema: input.jsonSchema });
    return responseText(response);
  }

  async generate(input: Parameters<AiProvider['generate']>[0]): Promise<string> {
    const response = await this.call(input.system, [{ text: input.prompt }], {
      responseMimeType: 'application/json',
      responseJsonSchema: input.jsonSchema,
    });
    return responseText(response);
  }

  async research(input: Parameters<AiProvider['research']>[0]): Promise<{ text: string; sources: AiSource[] }> {
    const response = await this.call(input.system, [{ text: input.prompt }], { tools: [{ googleSearch: {} }] });
    return {
      text: responseText(response),
      sources: webSources(response.candidates?.[0]?.groundingMetadata?.groundingChunks),
    };
  }

  private call(system: string, parts: Part[], options: GenerateContentConfig): Promise<GenerateContentResponse> {
    const generationConfig: GenerateContentConfig = { systemInstruction: system, temperature: 0.2, ...options };
    if (this.thinking) generationConfig.thinkingConfig = { thinkingLevel: THINKING_LEVELS[this.thinking] };
    return this.client.models.generateContent({
      model: this.model,
      contents: [{ role: 'user', parts }],
      config: generationConfig,
    });
  }
}

function responseText(response: GenerateContentResponse): string {
  const text = response.text;
  if (!text) {
    const reason = response.candidates?.[0]?.finishReason ?? response.promptFeedback?.blockReason ?? 'inconnue';
    throw new Error(`Réponse vide de Gemini (raison : ${reason}).`);
  }
  return text;
}

/** Sources web de la recherche Google, sans doublon (le titre est le nom du site). */
function webSources(chunks: { web?: { uri?: string; title?: string } }[] | undefined): AiSource[] {
  const seen = new Set<string>();
  const sources: AiSource[] = [];
  for (const chunk of chunks ?? []) {
    const uri = chunk.web?.uri;
    const title = chunk.web?.title?.trim() || (uri ? new URL(uri).hostname : '');
    if (!uri || !title || seen.has(title)) continue;
    seen.add(title);
    sources.push({ title, uri });
  }
  return sources;
}
