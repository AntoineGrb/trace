import { groupingOutputSchema, type GroupingOutput } from '@trace/shared';
import { groupingPrompt, type GroupingNoteInput, type GroupingPassageInput } from './prompts/grouping.js';
import { getProvider } from './provider.js';
import { runStructured, toJsonSchema } from './structured.js';

const jsonSchema = toJsonSchema(groupingOutputSchema);

// Élision dont le modèle a perdu l'apostrophe : « L égalité », « d une », « qu il ».
// Une de ces lettres isolée devant une voyelle (ou un h) n'est jamais un mot en
// français : on lui rend son apostrophe.
const LOST_ELISION =
  /(^|[\s(«"“—–-])(l|d|j|m|n|s|t|c|qu|jusqu|lorsqu|puisqu|quoiqu)\s+(?=[aeiouyhàâäéèêëîïôöûüœæ])/giu;

export function restoreElisions(text: string): string {
  return text.replace(LOST_ELISION, (_match, before: string, letters: string) => `${before}${letters}'`);
}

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

  return {
    output: {
      ...output,
      notes: output.notes.map((note) => ({
        ...note,
        title: restoreElisions(note.title.trim()),
        reformulation: restoreElisions(note.reformulation.trim()),
      })),
    },
    promptVersion: groupingPrompt.version,
    model: provider.model,
  };
}
