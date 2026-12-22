import { GoogleGenAI, type Part } from '@google/genai';
import type { AiProvider } from './provider.js';

const REQUEST_TIMEOUT_MS = 120_000;

/** Implémentation Gemini (Google AI Studio), en sortie structurée JSON. */
export class GeminiProvider implements AiProvider {
  readonly name = 'gemini' as const;
  readonly model: string;
  private readonly client: GoogleGenAI;

  constructor(options: { apiKey: string; model: string }) {
    this.model = options.model;
    this.client = new GoogleGenAI({
      apiKey: options.apiKey,
      httpOptions: {
        timeout: REQUEST_TIMEOUT_MS,
        // Relances intégrées du SDK sur les erreurs réseau, 429 et 5xx.
        retryOptions: { attempts: 4, initialDelay: 2, maxDelay: 30 },
      },
    });
  }

  extract(input: Parameters<AiProvider['extract']>[0]): Promise<string> {
    return this.call(input.system, input.jsonSchema, [
      { inlineData: { mimeType: input.mimeType, data: input.image.toString('base64') } },
      { text: input.prompt },
    ]);
  }

  generate(input: Parameters<AiProvider['generate']>[0]): Promise<string> {
    return this.call(input.system, input.jsonSchema, [{ text: input.prompt }]);
  }

  private async call(system: string, jsonSchema: object, parts: Part[]): Promise<string> {
    const response = await this.client.models.generateContent({
      model: this.model,
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction: system,
        responseMimeType: 'application/json',
        responseJsonSchema: jsonSchema,
        temperature: 0.2,
      },
    });
    const text = response.text;
    if (!text) {
      const reason = response.candidates?.[0]?.finishReason ?? response.promptFeedback?.blockReason ?? 'inconnue';
      throw new Error(`Réponse vide de Gemini (raison : ${reason}).`);
    }
    return text;
  }
}
