import { synthesisOutputSchema, type SynthesisOutput } from '@trace/shared';
import { synthesisPrompt, type SynthesisNoteInput } from './prompts/synthesis.js';
import { getProvider } from './provider.js';
import { runStructured, toJsonSchema } from './structured.js';

const jsonSchema = toJsonSchema(synthesisOutputSchema);

/**
 * Garde au plus une expression-clé entre `**` (la première) : les autres
 * marques sont retirées, ainsi qu'une marque orpheline.
 */
export function keepOneKeyPhrase(summary: string): string {
  let kept = false;
  const marked = summary.replace(/\*\*(.+?)\*\*/g, (_match, phrase: string) => {
    if (kept) return phrase;
    kept = true;
    return `**${phrase}**`;
  });
  // Astérisques restants hors d'une paire valide.
  const parts = marked.split(/(\*\*.+?\*\*)/g);
  return parts.map((part) => (/^\*\*.+\*\*$/.test(part) ? part : part.replace(/\*+/g, ''))).join('');
}

/**
 * Traitement 3 : synthèse du livre, régénérée en entier à partir de toutes ses notes.
 * Lève `AiOutputError` si la sortie reste invalide après la relance.
 */
export async function synthesizeBook(input: {
  bookTitle: string;
  author: string | null;
  notes: SynthesisNoteInput[];
}): Promise<{ output: SynthesisOutput; promptVersion: string; model: string }> {
  const provider = getProvider('synthesis');
  const prompt = synthesisPrompt.buildPrompt(input);

  // « 5 à 10 idées s'il y a assez de notes, sinon une par note au maximum. »
  const maxIdeas = input.notes.length < 5 ? Math.max(1, input.notes.length) : 10;
  const output = await runStructured({
    schema: synthesisOutputSchema,
    validate: (data) =>
      data.keyIdeas.length > maxIdeas
        ? `keyIdeas : ${data.keyIdeas.length} idées pour ${input.notes.length} notes, ${maxIdeas} au maximum`
        : null,
    call: (retryHint) =>
      provider.generate({
        system: synthesisPrompt.system,
        prompt: retryHint ? prompt + retryHint : prompt,
        jsonSchema,
      }),
  });

  return {
    output: {
      summary: keepOneKeyPhrase(output.summary.trim()),
      keyIdeas: output.keyIdeas.map((idea) => idea.trim()).filter(Boolean),
    },
    promptVersion: synthesisPrompt.version,
    model: provider.model,
  };
}
