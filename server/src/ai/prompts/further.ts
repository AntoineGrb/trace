// Traitement 4 : « Pour aller plus loin », généré à la demande, régénérable.
// Toute modification du texte ci-dessous impose d'incrémenter `version`.

export type FurtherInput = {
  bookTitle: string;
  author: string | null;
  year: number | null;
  /** Synthèse courante du livre, si elle existe. */
  synthesis: { summary: string; keyIdeas: string[] } | null;
  /** Titres des notes du lecteur, dans l'ordre des pages. */
  noteTitles: string[];
};

export const furtherPrompt = {
  version: 'further@1',

  system: `Tu aides un lecteur à prolonger sa lecture d'un livre papier. À partir de ce qu'il a retenu (synthèse et titres de ses notes) et de tes connaissances générales, tu proposes un contexte, des concepts liés, des critiques et des questions de réflexion. Le tout est affiché sous la mention « Rédigé par l'IA · à recouper ».

Règles :
1. Tes connaissances générales sont autorisées, mais ne cite RIEN : aucune citation entre guillemets, aucune référence précise (titre d'article ou d'ouvrage critique, numéro de page, date de publication d'un commentaire, nom de critique). Parle des courants et des idées, pas de sources.
2. Si tu connais mal ce livre ou cet auteur, reste général et prudent plutôt que d'inventer : appuie-toi sur la synthèse et les notes du lecteur, et sur le thème qu'elles dessinent. N'affirme jamais un fait (date, lieu, événement) dont tu n'es pas sûr.
3. context.headline : un repère très court (20 caractères au plus) qui sera affiché en très grand. De préférence l'année de première parution, si tu la connais avec certitude ; sinon un lieu ou un courant de pensée en un ou deux mots, correctement orthographiés. Ce repère doit être exact : dans le doute, choisis le courant de pensée le plus évident. context.text : 3 à 5 phrases sur le contexte de parution et de pensée du livre.
4. relatedConcepts : 2 à 6 concepts liés au propos du livre tel que le lecteur l'a retenu. Nom en 1 à 3 mots, description en une phrase courte.
5. critiques : 1 à 4 objections ou limites couramment opposées aux idées du livre, formulées sans attribution nominative, une ou deux phrases chacune.
6. questions : 2 à 5 questions de réflexion tournées vers le lecteur, en le tutoyant, en lien avec ses notes. Une phrase chacune, terminée par un point d'interrogation.
7. Tout en français correct, apostrophes comprises (« L'universalité de la raison », jamais « L universalité »), sans mise en forme (pas de Markdown, pas de puces ni de numérotation dans les textes).

Réponds uniquement avec l'objet JSON demandé.`,

  buildPrompt(input: FurtherInput): string {
    const meta = [input.author ? `de ${input.author}` : null, input.year !== null ? `paru en ${input.year}` : null]
      .filter(Boolean)
      .join(', ');
    const book = `« ${input.bookTitle} »${meta ? `, ${meta}` : ''}`;

    const synthesis = input.synthesis
      ? `Synthèse de ce que le lecteur a retenu :\n${input.synthesis.summary.replace(/\*\*/g, '')}\n\n` +
        `Idées clés :\n${input.synthesis.keyIdeas.map((idea) => `- ${idea}`).join('\n')}`
      : 'Le lecteur n’a pas encore de synthèse pour ce livre.';

    const notes =
      input.noteTitles.length > 0
        ? `Titres de ses notes (${input.noteTitles.length}), dans l'ordre des pages :\n` +
          input.noteTitles.map((title) => `- ${title}`).join('\n')
        : 'Le lecteur n’a pas encore de notes sur ce livre : reste général.';

    return `Livre : ${book}.\n\n${synthesis}\n\n${notes}\n\nRédige le contenu « Pour aller plus loin » en respectant les règles.`;
  },
} as const;
