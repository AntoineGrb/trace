import { groupingOutputSchema, type GroupingOutput } from '@trace/shared';
import { groupingPrompt, type GroupingNoteInput, type GroupingPassageInput } from './prompts/grouping.js';
import { getProvider } from './provider.js';
import { runStructured, toJsonSchema } from './structured.js';

const jsonSchema = toJsonSchema(groupingOutputSchema);

/**
 * Traitement 2 : regroupe les passages d'une session en notes. `validate`
 * contrôle les ids renvoyés (une réponse incohérente est relancée une fois).
 * Lève `AiOutputError` si la sortie reste invalide après la relance.
 */
export async function groupPassages(input: {
  bookTitle: string;
  author: string | null;
  notes: GroupingNoteInput[];
  passages: GroupingPassageInput[];
  validate: (output: GroupingOutput) => string | null;
}): Promise<{ output: GroupingOutput; promptVersion: string; model: string }> {
  const provider = getProvider('grouping');
  const prompt = groupingPrompt.buildPrompt(input);

  const output = await runStructured({
    schema: groupingOutputSchema,
    validate: input.validate,
    call: (retryHint) =>
      provider.generate({
        system: groupingPrompt.system,
        prompt: retryHint ? prompt + retryHint : prompt,
        jsonSchema,
      }),
  });

  return { output, promptVersion: groupingPrompt.version, model: provider.model };
}
