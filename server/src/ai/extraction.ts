import { extractionOutputSchema, type ExtractionOutput } from '@trace/shared';
import { extractionPrompt } from './prompts/extraction.js';
import { getProvider } from './provider.js';
import { runStructured, toJsonSchema } from './structured.js';

const jsonSchema = toJsonSchema(extractionOutputSchema);

/**
 * Traitement 1 : envoie une photo de page (JPEG ou PNG) au fournisseur d'extraction
 * et renvoie la sortie validée, avec la version du prompt à enregistrer.
 * Lève `AiOutputError` si la sortie reste invalide après une relance.
 */
export async function extractPassages(input: {
  image: Buffer;
  mimeType: 'image/jpeg' | 'image/png';
  bookTitle: string;
}): Promise<{ output: ExtractionOutput; promptVersion: string; model: string }> {
  const provider = getProvider('extraction');
  const prompt = extractionPrompt.buildPrompt({ bookTitle: input.bookTitle });

  const output = await runStructured({
    schema: extractionOutputSchema,
    call: (retryHint) =>
      provider.extract({
        image: input.image,
        mimeType: input.mimeType,
        system: extractionPrompt.system,
        prompt: retryHint ? prompt + retryHint : prompt,
        jsonSchema,
      }),
  });

  return { output, promptVersion: extractionPrompt.version, model: provider.model };
}
