// Formatage français des nombres, dates et durées.

/** « 1 livre », « 4 livres », « 0 note ». */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count > 1 ? pluralForm : singular}`;
}

export const pad2 = (n: number): string => String(n).padStart(2, '0');

const clock = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** « 22:14 ». */
export const formatClock = (ms: number): string => clock.format(ms);

/** « il y a 8 s », « il y a 3 min », « il y a 2 h ». */
export function formatAgo(elapsedMs: number): string {
  const seconds = Math.max(0, Math.round(elapsedMs / 1000));
  if (seconds < 60) return `il y a ${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  return `il y a ${Math.round(minutes / 60)} h`;
}

/** Auteur et année séparés d'un point médian, en omettant ce qui manque. */
export const joinMeta = (...parts: (string | number | null | undefined)[]): string =>
  parts.filter((part) => part !== null && part !== undefined && part !== '').join(' · ');

const SMALL_WORDS = new Set(['de', 'la', 'le', 'les', 'du', 'des', 'et', 'un', 'une', 'au', 'aux', 'the', 'of', 'and', 'a', 'an']);

/** Initiales d'un titre pour les vignettes : « Discours de la méthode » → « DM ». */
export function titleInitials(title: string): string {
  const words = title
    .replace(/[’']/g, ' ')
    .split(/[\s,.:;!?()-]+/)
    .filter((word) => word.length > 0 && !SMALL_WORDS.has(word.toLowerCase()));
  if (words.length === 0) return title.slice(0, 2).toUpperCase();
  const first = words[0]!;
  const last = words.length > 1 ? words[words.length - 1]! : '';
  return (first[0]! + (last[0] ?? first[1] ?? '')).toUpperCase();
}

const dayMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });

/** « 20 déc. ». */
export const formatDayMonth = (ms: number): string => dayMonth.format(ms);

/** « P. 9 », « P. 21-22 », ou null si aucune page n'est connue. */
export function pageLabel(start: number | null, end: number | null = start): string | null {
  if (start === null) return null;
  return end === null || end === start ? `P. ${start}` : `P. ${start}-${end}`;
}

/** Découpe « texte **expression** texte » en morceaux, `marked` pour ce qui était entre `**`. */
export function splitMarked(text: string): { text: string; marked: boolean }[] {
  return text
    .split(/\*\*(.+?)\*\*/g)
    .map((part, index) => ({ text: part, marked: index % 2 === 1 }))
    .filter((part) => part.text !== '');
}

/** Découpe un texte renvoyé par la recherche : `marked` pour les mots trouvés (entre \u0002 et \u0003). */
export function splitHighlight(text: string): { text: string; marked: boolean }[] {
  return text
    // Mots trouvés côte à côte (« bon sens ») : une seule marque.
    .replace(/\u0003(\s+)\u0002/g, '$1')
    .split(/\u0002(.*?)\u0003/gs)
    .map((part, index) => ({ text: part, marked: index % 2 === 1 }))
    .filter((part) => part.text !== '');
}

const BOOK_COLORS = ['#ff6b3d', '#ff8ad8', '#4cc9ff', '#3ddc97', '#ffd23f', '#b9a5ff'];

/** Couleur de pastille d'un livre, dérivée de son id (palette fixe de 6 couleurs). */
export const bookColor = (bookId: number): string => BOOK_COLORS[(bookId - 1) % BOOK_COLORS.length]!;
