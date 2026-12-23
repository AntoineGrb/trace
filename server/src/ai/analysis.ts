import { analysisOutputSchema, type AnalysisOutput } from '@trace/shared';
import { restoreElisions } from './grouping.js';
import { analysisPrompt, type AnalysisNoteInput } from './prompts/analysis.js';
import { getProvider } from './provider.js';
import { runStructured, toJsonSchema } from './structured.js';

const jsonSchema = toJsonSchema(analysisOutputSchema);

/** Exactement une analyse par note demandée. */
function validateAnalyses(output: AnalysisOutput, noteIds: number[]): string | null {
  const expected = new Set(noteIds);
  const seen = new Set<number>();
  for (const { noteId } of output.analyses) {
    if (!expected.has(noteId)) return `analyses : la note ${noteId} n'a pas été demandée`;
    if (seen.has(noteId)) return `analyses : la note ${noteId} est analysée deux fois`;
    seen.add(noteId);
  }
  const missing = noteIds.filter((id) => !seen.has(id));
  return missing.length > 0 ? `analyses : notes oubliées : ${missing.join(', ')}` : null;
}

/**
 * Analyse d'un lot de notes (passages, contexte, interprétation de l'IA).
 * Lève `AiOutputError` si la sortie reste invalide après la relance.
 */
export async function analyzeNotes(input: {
  bookTitle: string;
  author: string | null;
  notes: AnalysisNoteInput[];
}): Promise<{ analyses: Map<number, string>; promptVersion: string; model: string }> {
  const provider = getProvider('analysis');
  const prompt = analysisPrompt.buildPrompt(input);
  const noteIds = input.notes.map((note) => note.noteId);

  const output = await runStructured({
    schema: analysisOutputSchema,
    validate: (data) => validateAnalyses(data, noteIds),
    call: (retryHint) =>
      provider.generate({
        system: analysisPrompt.system,
        prompt: retryHint ? prompt + retryHint : prompt,
        jsonSchema,
      }),
  });

  const analyses = new Map(
    output.analyses.map(({ noteId, analysis }) => [
      noteId,
      restoreElisions(analysis.trim().replace(/\n{3,}/g, '\n\n')),
    ]),
  );
  return { analyses, promptVersion: analysisPrompt.version, model: provider.model };
}
