import { keyIdeasOutputSchema } from '@trace/shared';
import { restoreElisions } from './grouping.js';
import { keyIdeasPrompt, type KeyIdeasNoteInput } from './prompts/keyIdeas.js';
import { getProvider } from './provider.js';
import { runStructured, toJsonSchema } from './structured.js';

const jsonSchema = toJsonSchema(keyIdeasOutputSchema);

/**
 * Points clés des notes d'un livre, régénérés en entier à partir de toutes ses notes.
 * Lève `AiOutputError` si la sortie reste invalide après la relance.
 */
export async function extractKeyIdeas(input: {
  bookTitle: string;
  author: string | null;
  notes: KeyIdeasNoteInput[];
}): Promise<{ ideas: string[]; promptVersion: string; model: string }> {
  const provider = getProvider('keyIdeas');
  const prompt = keyIdeasPrompt.buildPrompt(input);

  // « 5 à 10 idées s'il y a assez de notes, sinon une par note au maximum. »
  const maxIdeas = input.notes.length < 5 ? Math.max(1, input.notes.length) : 10;
  const output = await runStructured({
    schema: keyIdeasOutputSchema,
    validate: (data) =>
      data.keyIdeas.length > maxIdeas
        ? `keyIdeas : ${data.keyIdeas.length} idées pour ${input.notes.length} notes, ${maxIdeas} au maximum`
        : null,
    call: (retryHint) =>
      provider.generate({
        system: keyIdeasPrompt.system,
        prompt: retryHint ? prompt + retryHint : prompt,
        jsonSchema,
      }),
  });

  return {
    ideas: output.keyIdeas.map((idea) => restoreElisions(idea.trim())).filter(Boolean),
    promptVersion: keyIdeasPrompt.version,
    model: provider.model,
  };
}
