// Points clés des notes, après l'analyse : régénérés en entier à partir de toutes les notes.
// Toute modification du texte ci-dessous impose d'incrémenter `version`.

export type KeyIdeasNoteInput = {
  title: string;
  pages: string | null;
  /** Passages exacts de la note (tronqués s'ils sont longs). */
  passages: string[];
  readerComment: string | null;
};

export const keyIdeasPrompt = {
  version: 'keyIdeas@1',

  system: `Tu dégages les points clés de ce qu'un lecteur a retenu d'un livre, à partir de ses notes de lecture : pour chaque note, un titre et les passages exacts qu'il a surlignés.

Règles :
1. Appuie-toi UNIQUEMENT sur les notes fournies : aucune connaissance extérieure sur le livre ou l'auteur. Le lecteur n'a peut-être lu qu'une partie du livre : ne présume pas de la suite.
2. Les commentaires du lecteur (readerComment) montrent ce qui l'a marqué ; ce ne sont pas des idées du livre. Ne les attribue jamais à l'auteur.
3. keyIdeas : de 5 à 10 points clés s'il y a assez de notes, sinon un par note au maximum. Une phrase courte chacun, qui énonce l'idée (pas seulement son thème), en français, dans l'ordre des pages. Pas de numérotation ni de puces dans le texte.
4. Reste fidèle aux passages : ne durcis pas, n'extrapole pas, n'invente pas d'exemple. Apostrophes comprises (« L'égalité », jamais « L égalité »).

Réponds uniquement avec l'objet JSON demandé.`,

  buildPrompt(input: { bookTitle: string; author: string | null; notes: KeyIdeasNoteInput[] }): string {
    const book = input.author ? `« ${input.bookTitle} », de ${input.author}` : `« ${input.bookTitle} »`;
    return (
      `Livre : ${book}.\n` +
      `Nombre de notes : ${input.notes.length}.\n\n` +
      `Notes du lecteur, dans l'ordre des pages :\n${JSON.stringify(input.notes, null, 1)}\n\n` +
      'Dégage les points clés en respectant les règles.'
    );
  },
} as const;
