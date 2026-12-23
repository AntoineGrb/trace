import { synthesisOutputSchema, type SynthesisOutput } from '@trace/shared';
import { restoreElisions } from './grouping.js';
import { synthesisPrompt, type SynthesisInput } from './prompts/synthesis.js';
import { getProvider, type AiSource } from './provider.js';
import { runStructured, toJsonSchema } from './structured.js';

const jsonSchema = toJsonSchema(synthesisOutputSchema);

/** En dessous, la synthèse n'est pas assez substantielle : relance. */
const MIN_THEMES = 3;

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

function validateSynthesis(output: SynthesisOutput): string | null {
  if (output.status === 'insufficient') {
    return output.reason?.trim() ? null : 'reason : obligatoire quand status = insufficient';
  }
  if (!output.summary.trim()) return 'summary : obligatoire quand status = ok';
  if (output.themes.length < MIN_THEMES) {
    return `themes : ${output.themes.length} points, ${MIN_THEMES} au moins quand status = ok`;
  }
  return null;
}

export type SynthesisResult =
  | {
      status: 'done';
      summary: string;
      context: string | null;
      themes: { title: string; text: string }[];
      sources: AiSource[];
    }
  | { status: 'insufficient'; reason: string };

/** Recherches documentaires tentées avant de conclure qu'il n'y a rien de fiable sur le web. */
const RESEARCH_ATTEMPTS = 2;

const NOTHING_FOUND = 'La recherche web n’a trouvé aucune page sur ce livre.';

/**
 * Traitement 3 : synthèse du livre lui-même. D'abord une recherche documentaire
 * avec Google (texte libre, sources réelles), puis la rédaction en JSON à partir
 * du seul rapport. Sans aucune page trouvée, ou si l'IA juge le rapport trop
 * mince, le résultat est `insufficient`.
 * Lève `AiOutputError` si la sortie reste invalide après la relance.
 */
export async function synthesizeBook(
  input: SynthesisInput,
): Promise<{ result: SynthesisResult; promptVersion: string; model: string }> {
  const provider = getProvider('synthesis');
  const meta = { promptVersion: synthesisPrompt.version, model: provider.model };

  // 1. Recherche : relancée une fois si le modèle a répondu sans chercher.
  let research = { text: '', sources: [] as AiSource[] };
  for (let attempt = 1; attempt <= RESEARCH_ATTEMPTS && research.sources.length === 0; attempt++) {
    research = await provider.research({
      system: synthesisPrompt.research.system,
      prompt: synthesisPrompt.research.buildPrompt(input),
    });
  }
  if (research.sources.length === 0) return { result: { status: 'insufficient', reason: NOTHING_FOUND }, ...meta };

  // 2. Rédaction, à partir du seul rapport.
  const prompt = synthesisPrompt.write.buildPrompt(input, research.text);
  const output = await runStructured({
    schema: synthesisOutputSchema,
    validate: validateSynthesis,
    call: (retryHint) =>
      provider.generate({
        system: synthesisPrompt.write.system,
        prompt: retryHint ? prompt + retryHint : prompt,
        jsonSchema,
      }),
  });

  const clean = (text: string) => restoreElisions(text.trim());
  const result: SynthesisResult =
    output.status === 'insufficient'
      ? { status: 'insufficient', reason: clean(output.reason ?? '') }
      : {
          status: 'done',
          summary: keepOneKeyPhrase(clean(output.summary)),
          context: output.context?.trim() ? clean(output.context) : null,
          themes: output.themes.map((theme) => ({ title: clean(theme.title), text: clean(theme.text) })),
          sources: research.sources,
        };
  return { result, ...meta };
}
