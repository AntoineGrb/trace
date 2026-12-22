import { furtherOutputSchema, type FurtherOutput } from '@trace/shared';
import { furtherPrompt, type FurtherInput } from './prompts/further.js';
import { getProvider } from './provider.js';
import { runStructured, toJsonSchema } from './structured.js';

const jsonSchema = toJsonSchema(furtherOutputSchema);

/** Retire les guillemets français ou droits qui entourent un texte entier. */
const unquote = (text: string): string => text.trim().replace(/^[«"“]\s*(.*?)\s*[»"”]$/s, '$1');

/**
 * Traitement 4 : « Pour aller plus loin ». Lève `AiOutputError` si la sortie
 * reste invalide après la relance.
 */
export async function generateFurther(
  input: FurtherInput,
): Promise<{ output: FurtherOutput; promptVersion: string; model: string }> {
  const provider = getProvider('further');
  const prompt = furtherPrompt.buildPrompt(input);

  const output = await runStructured({
    schema: furtherOutputSchema,
    call: (retryHint) =>
      provider.generate({
        system: furtherPrompt.system,
        prompt: retryHint ? prompt + retryHint : prompt,
        jsonSchema,
      }),
  });

  return {
    output: {
      context: { headline: output.context.headline.trim(), text: output.context.text.trim() },
      relatedConcepts: output.relatedConcepts.map((concept) => ({
        name: concept.name.trim(),
        description: concept.description.trim(),
      })),
      critiques: output.critiques.map((critique) => critique.trim()),
      questions: output.questions.map(unquote),
    },
    promptVersion: furtherPrompt.version,
    model: provider.model,
  };
}
