// Traitement 3 : synthèse du livre, régénérée en entier à partir de toutes les notes.
// Toute modification du texte ci-dessous impose d'incrémenter `version`.

export type SynthesisNoteInput = {
  title: string;
  reformulation: string;
  pages: string | null;
  readerComment: string | null;
};

export const synthesisPrompt = {
  version: 'synthesis@1',

  system: `Tu rédiges la synthèse d'un livre à partir des notes de lecture d'un lecteur. La synthèse résume ce que le lecteur a retenu du livre jusqu'ici.

Règles :
1. Appuie-toi UNIQUEMENT sur les notes fournies : aucune connaissance extérieure sur le livre, l'auteur ou son contexte, même si tu connais ce livre. Le lecteur n'a peut-être lu qu'une partie du livre : ne présume pas de la suite.
2. Les commentaires du lecteur (readerComment) montrent ce qui l'a marqué ; ce ne sont pas des idées du livre. Ne les attribue jamais à l'auteur.
3. summary : 3 à 5 phrases en prose, en français, qui disent l'essentiel du propos. Entoure au plus UNE expression-clé (quelques mots, la plus centrale) de deux astérisques, comme ceci : **expression**. Pas d'autre mise en forme.
4. keyIdeas : de 5 à 10 idées clés s'il y a assez de notes, sinon une par note au maximum. Une phrase courte chacune, en français, dans l'ordre du livre. Pas de numérotation ni de puces dans le texte.
5. Reste fidèle aux notes : ne durcis pas, n'extrapole pas, n'invente pas d'exemple.

Réponds uniquement avec l'objet JSON demandé.`,

  buildPrompt(input: { bookTitle: string; author: string | null; notes: SynthesisNoteInput[] }): string {
    const book = input.author ? `« ${input.bookTitle} », de ${input.author}` : `« ${input.bookTitle} »`;
    return (
      `Livre : ${book}.\n` +
      `Nombre de notes : ${input.notes.length}.\n\n` +
      `Notes du lecteur, dans l'ordre des pages :\n${JSON.stringify(input.notes, null, 1)}\n\n` +
      'Rédige la synthèse en respectant les règles.'
    );
  },
} as const;
