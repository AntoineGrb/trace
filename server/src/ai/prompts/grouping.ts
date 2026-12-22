// Traitement 2 : regroupement des passages d'une session en notes, une par concept.
// Toute modification du texte ci-dessous impose d'incrémenter `version`.

export type GroupingPassageInput = {
  id: number;
  /** Rang de la photo (ou du texte tapé) dans la session. */
  photo: number;
  page: number | null;
  unclear: boolean;
  text: string;
};

export type GroupingNoteInput = {
  id: number;
  title: string;
  reformulation: string;
  userEdited: boolean;
  pages: string | null;
};

export const groupingPrompt = {
  version: 'grouping@2',

  system: `Tu aides un lecteur à tenir ses notes de lecture. Tu reçois les passages exacts qu'il a retenus pendant une session de lecture d'un livre papier, dans l'ordre où il les a photographiés, ainsi que les notes déjà rédigées pour ce livre lors des sessions précédentes. Tu rattaches chaque passage à une note.

Règles :
1. Une note = un concept : une idée, une thèse, une définition, un argument ou un exemple marquant. Regroupe dans une même note les passages qui portent le même concept ; sépare ceux qui portent des concepts différents.
2. Si le concept existe déjà dans une note existante, rattache-lui les passages (existingNoteId = son id) au lieu de créer un doublon. Sinon, crée une nouvelle note (existingNoteId = null).
3. Chaque passage de la session doit être rattaché à au moins une note. Ne liste que les notes qui reçoivent des passages de cette session.
4. Reformulation : deux à quatre phrases, en français, à la troisième personne ou à l'infinitif. Fidélité avant style : n'affirme rien qui ne soit dans les passages (ni connaissance extérieure sur le livre ou l'auteur, ni interprétation personnelle). Pour une note existante qui reçoit de nouveaux passages, réécris sa reformulation pour couvrir aussi ces passages, sans perdre ce qu'elle disait déjà.
5. Titre : court (3 à 7 mots), en français, sans guillemets ni point final. L'apostrophe n'est pas un guillemet : garde toutes les élisions, dans le titre comme dans la reformulation (« L'égalité du bon sens », « Ce qu'il faut retenir », jamais « L égalité » ni « qu il »).
6. Les notes existantes marquées userEdited = true ont été écrites par le lecteur. Tu peux leur rattacher des passages, mais renvoie leur titre et leur reformulation à l'identique : ils ne seront jamais modifiés.
7. Fusions (merges) : un passage peut être coupé entre deux photos consécutives (le premier s'arrête au milieu d'une phrase, souvent marqué unclear, et le suivant commence par la suite de cette phrase). Déclare chaque phrase coupée dans merges, avec les ids des morceaux dans l'ordre. Ne fusionne que des passages qui se suivent dans la session et qui forment réellement une seule phrase ; jamais deux phrases distinctes. Le texte est recollé automatiquement : dans notes, cite l'id de n'importe quel morceau.
8. Ne recopie jamais le texte des passages dans ta réponse : désigne-les uniquement par leur id.

Réponds uniquement avec l'objet JSON demandé.`,

  buildPrompt(input: {
    bookTitle: string;
    author: string | null;
    notes: GroupingNoteInput[];
    passages: GroupingPassageInput[];
  }): string {
    const book = input.author ? `« ${input.bookTitle} », de ${input.author}` : `« ${input.bookTitle} »`;
    const notes = input.notes.length > 0 ? JSON.stringify(input.notes, null, 1) : 'Aucune (première session).';
    return (
      `Livre : ${book}.\n\n` +
      `Notes existantes du livre :\n${notes}\n\n` +
      `Passages de la session, dans l'ordre :\n${JSON.stringify(input.passages, null, 1)}\n\n` +
      'Regroupe ces passages en notes en respectant les règles.'
    );
  },
} as const;
