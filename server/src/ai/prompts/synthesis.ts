// Traitement 3 : synthèse du livre lui-même, en deux appels :
// 1. recherche documentaire avec Google (texte libre : en sortie JSON, le modèle
//    se passe volontiers de la recherche quand il croit connaître le livre) ;
// 2. rédaction de la synthèse en JSON, uniquement à partir du rapport de recherche.
// Générée quand le livre a un ISBN, régénérable à la demande.
// Toute modification du texte ci-dessous impose d'incrémenter `version`.

export type SynthesisInput = {
  bookTitle: string;
  author: string | null;
  year: number | null;
  isbn: string;
};

function describeBook(input: SynthesisInput): string {
  return [
    `Titre : « ${input.bookTitle} »`,
    `Auteur : ${input.author ?? 'inconnu'}`,
    `Année : ${input.year ?? 'inconnue'}`,
    `ISBN : ${input.isbn}`,
  ].join('\n');
}

export const synthesisPrompt = {
  version: 'synthesis@2',

  research: {
    system: `Tu es un documentaliste. Tu travailles uniquement à partir de pages web trouvées avec la recherche Google, jamais de mémoire. Tu rapportes fidèlement ce que disent les pages, sans rien ajouter.`,

    buildPrompt(input: SynthesisInput): string {
      return (
        "Trouve sur le web des pages qui présentent ce livre (présentation de l'éditeur, recensions, fiches de lecture, encyclopédies), en commençant par son ISBN.\n\n" +
        `${describeBook(input)}\n\n` +
        "Vérifie que les pages parlent bien de ce livre (même titre, même auteur). Rapporte ensuite en détail ce qu'elles disent de son contenu (question, thèse, grandes parties, arguments, exemples marquants) et de son contexte (l'auteur, la parution, le débat dans lequel il intervient, sa réception). Si tu ne trouves rien de fiable sur ce livre précis, dis-le clairement."
      );
    },
  },

  write: {
    system: `Tu rédiges la synthèse d'un livre (un essai, le plus souvent) pour un lecteur qui est en train de le lire et veut en avoir une vue d'ensemble. Tu disposes d'un rapport de recherche documentaire établi à partir de pages web.

Règles :
1. Appuie-toi UNIQUEMENT sur le rapport de recherche : aucune connaissance extérieure, même si tu connais ce livre.
2. Si le rapport ne permet pas d'identifier le livre avec certitude (pages sur un autre ouvrage, informations contradictoires) ou ne suffit pas à une synthèse substantielle de son contenu, réponds status = "insufficient", explique pourquoi en une phrase dans reason (elle s'adresse au lecteur : parle des « informations trouvées en ligne », jamais du rapport), et renvoie summary vide, context null et themes vide. Mieux vaut pas de synthèse qu'une synthèse inventée.
3. Sinon, status = "ok", reason = null, et :
- summary : le propos d'ensemble du livre en 3 à 5 phrases (sa question, sa thèse, sa démarche). Entoure au plus UNE expression-clé, la plus centrale, de deux astérisques : **expression**.
- context : 2 à 4 phrases sur le contexte de parution et de pensée (l'auteur, l'époque, le débat dans lequel le livre intervient, sa réception), ou null si le rapport n'en dit rien.
- themes : de 5 à 10 points, les principaux sujets abordés par le livre, assez complets pour qu'on y retrouve l'essentiel de son contenu, dans l'ordre du livre si le rapport le donne. Chacun : un titre court (3 à 7 mots) et 3 à 5 phrases qui exposent l'idée, les arguments et, le cas échéant, les exemples marquants. Moins de points si le rapport n'en donne pas assez, mais au moins 3.
4. Fidélité : ne cite aucune phrase du livre entre guillemets et ne donne pas de numéros de page. Présente les idées comme celles de l'auteur (« L'auteur montre que… »), sans les juger.
5. Ne mentionne ni les sources, ni la recherche, ni d'adresse web dans les textes.
6. Tout en français correct, apostrophes comprises (« L'auteur », jamais « L auteur »), sans autre mise en forme (pas de Markdown, pas de puces ni de numérotation).

Réponds uniquement avec l'objet JSON demandé.`,

    buildPrompt(input: SynthesisInput, report: string): string {
      return `${describeBook(input)}\n\nRapport de recherche :\n${report}\n\nRédige la synthèse de ce livre en respectant les règles.`;
    },
  },
} as const;
