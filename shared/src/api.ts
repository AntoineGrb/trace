import { z } from 'zod';

// Types des requêtes et réponses de l'API, partagés entre le serveur et le front.
// Les dates sont transmises en millisecondes depuis l'époque Unix.

/** Corps d'erreur renvoyé par toutes les routes en échec. */
export type ApiErrorBody = { error: string };

export type HealthResponse = { ok: true };

// --- Authentification ----------------------------------------------------------

export const loginBodySchema = z.object({
  password: z.string().min(1, 'Mot de passe requis.').max(512),
});
export type LoginBody = z.infer<typeof loginBodySchema>;

export type AuthResponse = { ok: true };

// --- Livres --------------------------------------------------------------------

/** Livre tel qu'affiché dans les listes et en-têtes. */
export type BookRef = {
  id: number;
  title: string;
  author: string | null;
  year: number | null;
  /** Une couverture locale est disponible sur `/api/books/:id/cover`. */
  hasCover: boolean;
};

export type BookSummary = BookRef & {
  notesCount: number;
  /** Début de la dernière session, sinon null. */
  lastSessionAt: number | null;
};

/** Session active, telle que montrée par la bibliothèque (carte « Session ouverte »). */
export type ActiveSession = {
  id: number;
  number: number;
  startedAt: number;
  capturesCount: number;
  book: BookRef;
};

export type LibraryResponse = {
  books: BookSummary[];
  totalNotes: number;
  activeSession: ActiveSession | null;
};

export type BookDetail = BookRef & {
  /** ISBN normalisé (sans tirets) : sans lui, pas de synthèse du livre. */
  isbn: string | null;
  notesCount: number;
  sessionsCount: number;
  /** Session active de ce livre, s'il y en a une. */
  activeSessionId: number | null;
  /** Une session terminée de ce livre est en cours de consolidation (notes, analyses, points clés). */
  updating: boolean;
};

/** Un résultat de recherche Open Library (écran 2). */
export type BookLookupResult = {
  openLibraryId: string;
  title: string;
  author: string | null;
  year: number | null;
  coverId: number | null;
  /** Un ISBN de l'œuvre (ISBN-13 de préférence), s'il est connu. */
  isbn: string | null;
};

export type BookLookupResponse = {
  results: BookLookupResult[];
  /** Open Library n'a pas répondu (délai dépassé, erreur réseau…). */
  unavailable: boolean;
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

/** ISBN-10 ou ISBN-13, tirets et espaces tolérés ; renvoie la forme compacte, sinon null. */
export function normalizeIsbn(value: string): string | null {
  const compact = value.replace(/[\s-]/g, '').toUpperCase();
  return /^(\d{9}[\dX]|\d{13})$/.test(compact) ? compact : null;
}

const isbnSchema = z
  .string()
  .trim()
  .max(32)
  .nullish()
  .transform((value, ctx) => {
    if (!value) return null;
    const isbn = normalizeIsbn(value);
    if (!isbn) {
      ctx.addIssue({ code: 'custom', message: 'ISBN invalide (10 ou 13 chiffres).' });
      return z.NEVER;
    }
    return isbn;
  });

const yearSchema = z
  .number({ error: 'L’année doit être un nombre.' })
  .int('L’année doit être un nombre entier.')
  .min(-3000, 'Année invalide.')
  .max(3000, 'Année invalide.')
  .nullish()
  .transform((value) => value ?? null);

export const createBookBodySchema = z.object({
  title: z.string().trim().min(1, 'Le titre est obligatoire.').max(300),
  author: optionalText(200),
  year: yearSchema,
  openLibraryId: optionalText(64),
  coverId: z.number().int().positive().nullish().transform((value) => value ?? null),
  isbn: isbnSchema,
  startSession: z.boolean().default(false),
});
export type CreateBookBody = z.input<typeof createBookBodySchema>;

export type CreateBookResponse = {
  book: BookRef;
  /** Session démarrée si `startSession` était demandé. */
  sessionId: number | null;
};

export const updateBookBodySchema = z.object({
  title: z.string().trim().min(1, 'Le titre est obligatoire.').max(300).optional(),
  author: optionalText(200).optional(),
  year: yearSchema.optional(),
  isbn: isbnSchema.optional(),
});
export type UpdateBookBody = z.input<typeof updateBookBodySchema>;

// --- Sessions ------------------------------------------------------------------

export type SessionStatus = 'active' | 'consolidating' | 'closed';

/** Étapes de la consolidation, dans l'ordre. */
export type ConsolidationStep = 'notes' | 'analysis' | 'key_ideas';

/** Corps d'une réponse 409 : une session est déjà active sur un autre livre. */
export type SessionConflictBody = ApiErrorBody & {
  conflict: { sessionId: number; book: BookRef };
};

export type StartSessionResponse = { sessionId: number };

export type CaptureStatus = 'uploaded' | 'processing' | 'done' | 'error';

export type CaptureDto = {
  id: number;
  position: number;
  kind: 'photo' | 'text';
  status: CaptureStatus;
  /** Message lisible en français. */
  error: string | null;
  errorKind: 'illegible' | 'technical' | null;
  aiRemark: string | null;
  /** L'image est encore sur le serveur (« Relancer l'IA » possible). */
  hasImage: boolean;
  createdAt: number;
  processedAt: number | null;
  passagesCount: number;
  /** Texte du premier passage (la carte le tronque). */
  excerpt: string | null;
  /** Page du premier passage, si connue. */
  page: number | null;
  /** Remarque de l'IA ou passage peu lisible : « partiellement lisible ». */
  partial: boolean;
};

export type SessionDetail = {
  id: number;
  number: number;
  status: SessionStatus;
  startedAt: number;
  endedAt: number | null;
  comment: string | null;
  consolidationStep: ConsolidationStep | null;
  error: string | null;
  book: BookRef;
  captures: CaptureDto[];
  /** Heure du serveur, pour corriger le décalage d'horloge du téléphone. */
  serverNow: number;
};

export type EndSessionResponse = {
  /** La session n'avait aucune capture : elle a été supprimée. */
  deleted: boolean;
};

/** Données de l'écran 5 (fin de session). */
export type SessionSummary = {
  id: number;
  number: number;
  status: SessionStatus;
  consolidationStep: ConsolidationStep | null;
  /** Message de l'échec de la consolidation (« Relancer » possible). */
  error: string | null;
  book: BookRef;
  durationMinutes: number;
  /** Captures `done` (« pages lues »). */
  pagesRead: number;
  passagesCount: number;
  /** Captures encore lues par l'IA : la consolidation les attend. */
  pendingCaptures: number;
  /** Captures en erreur, ignorées par la consolidation. */
  ignoredCaptures: number;
  /** Notes créées par la session ou ayant reçu un de ses passages. */
  notes: { id: number; title: string }[];
  comment: string | null;
};

export const updateSessionBodySchema = z.object({
  comment: z
    .string()
    .trim()
    .max(5000)
    .nullable()
    .transform((value) => (value ? value : null)),
});
export type UpdateSessionBody = z.input<typeof updateSessionBodySchema>;

// --- Captures ------------------------------------------------------------------

/** Taille maximale d'une photo envoyée. */
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export const textCaptureBodySchema = z.object({
  text: z.string().trim().min(1, 'Le passage est vide.').max(10_000, 'Le passage est trop long.'),
  page: z
    .number({ error: 'La page doit être un nombre.' })
    .int('La page doit être un nombre entier.')
    .min(0, 'Page invalide.')
    .max(100_000, 'Page invalide.')
    .nullish()
    .transform((value) => value ?? null),
});
export type TextCaptureBody = z.input<typeof textCaptureBodySchema>;

// --- Notes ---------------------------------------------------------------------

export type PassageDto = {
  id: number;
  text: string;
  page: number | null;
  /** Coupé ou en partie illisible : « peu lisible ». */
  unclear: boolean;
  /** Texte autour du passage sur la photo, mot pour mot (null pour un passage tapé). */
  contextBefore: string | null;
  contextAfter: string | null;
};

export type NoteDto = {
  id: number;
  title: string;
  /** Analyse de l'IA (passages, contexte, interprétation) ; null tant qu'elle n'est pas rédigée. */
  analysis: string | null;
  comment: string | null;
  /** Titre modifié à la main : l'IA ne le réécrit plus. */
  userEdited: boolean;
  /** Numéro de la session de création (null si elle a disparu). */
  sessionNumber: number | null;
  pageStart: number | null;
  pageEnd: number | null;
  /** Passages exacts, dans l'ordre des pages. */
  passages: PassageDto[];
  createdAt: number;
  updatedAt: number;
};

export type NotesResponse = { notes: NoteDto[] };

const noteText = (label: string, max: number) =>
  z.string().trim().min(1, `${label} ne peut pas être vide.`).max(max, `${label} est trop long.`);

export const updateNoteBodySchema = z.object({
  title: noteText('Le titre', 200).optional(),
  comment: z
    .string()
    .trim()
    .max(5000, 'Le commentaire est trop long.')
    .nullish()
    .transform((value) => (value ? value : null))
    .optional(),
});
export type UpdateNoteBody = z.input<typeof updateNoteBodySchema>;

export const updatePassageBodySchema = z.object({
  text: noteText('Le passage', 10_000).optional(),
  page: textCaptureBodySchema.shape.page.optional(),
});
export type UpdatePassageBody = z.input<typeof updatePassageBodySchema>;

// --- Synthèse ------------------------------------------------------------------

export type SynthesisStatus = 'pending' | 'processing' | 'done' | 'insufficient' | 'error';

export type WebSource = { title: string; uri: string };

/**
 * Synthèse du livre lui-même (recherches web), générée une fois quand le livre a
 * un ISBN, régénérable. Le contenu précédent reste lisible pendant une régénération.
 */
export type SynthesisDto = {
  status: SynthesisStatus;
  /** Message lisible de l'échec de la dernière génération. */
  error: string | null;
  /** Statut `insufficient` : pourquoi l'IA n'a pas proposé de synthèse. */
  reason: string | null;
  /** null tant qu'aucune génération n'a abouti. */
  content: {
    /** Prose ; une expression-clé peut être entourée de ** **. */
    summary: string;
    context: string | null;
    themes: { title: string; text: string }[];
    sources: WebSource[];
  } | null;
  generatedAt: number | null;
};

/** Points clés tirés des notes du lecteur, régénérés à chaque fin de session. */
export type KeyIdeasDto = {
  ideas: string[];
  notesCount: number;
  generatedAt: number;
};

export type SynthesisResponse = {
  /** Sans ISBN, pas de synthèse du livre. */
  hasIsbn: boolean;
  synthesis: SynthesisDto | null;
  keyIdeas: KeyIdeasDto | null;
  /** Une session de ce livre est en cours de consolidation : les points clés vont changer. */
  updating: boolean;
};

// --- Pour aller plus loin ------------------------------------------------------

export type FurtherStatus = 'pending' | 'processing' | 'done' | 'error';

export type RelatedConceptDto = { name: string; description: string };

/** Contenu « Plus loin » d'un livre. Le contenu précédent reste lisible pendant une régénération. */
export type FurtherDto = {
  status: FurtherStatus;
  /** Message lisible de l'échec de la dernière génération. */
  error: string | null;
  /** null tant qu'aucune génération n'a abouti. */
  content: {
    headline: string;
    context: string;
    relatedConcepts: RelatedConceptDto[];
    critiques: string[];
    questions: string[];
  } | null;
  /** Modifié à la main depuis la dernière génération (régénérer le remplacera). */
  userEdited: boolean;
  generatedAt: number | null;
};

export type FurtherResponse = { further: FurtherDto | null };

const furtherItem = (label: string) => noteText(label, 2000);

export const updateFurtherBodySchema = z.object({
  headline: z.string().trim().min(1, 'Le repère ne peut pas être vide.').max(40, 'Le repère est trop long.').optional(),
  context: noteText('Le contexte', 5000).optional(),
  relatedConcepts: z
    .array(z.object({ name: noteText('Le nom du concept', 100), description: furtherItem('La description') }))
    .max(12, 'Douze concepts au plus.')
    .optional(),
  critiques: z.array(furtherItem('Une critique')).max(10, 'Dix critiques au plus.').optional(),
  questions: z.array(furtherItem('Une question')).max(10, 'Dix questions au plus.').optional(),
});
export type UpdateFurtherBody = z.input<typeof updateFurtherBodySchema>;

// --- Recherche -----------------------------------------------------------------

/**
 * Les textes renvoyés par la recherche entourent les mots trouvés de
 * `SEARCH_MARK_START` et `SEARCH_MARK_END` (le front les rend avec `Mark`).
 */
export const SEARCH_MARK_START = '\u0002';
export const SEARCH_MARK_END = '\u0003';

export type SearchType = 'all' | 'notes' | 'comments' | 'books';

export type SearchBookRef = { id: number; title: string };

export type SearchResult =
  /** Une note (trouvée par son titre ou l'un de ses passages). */
  | {
      kind: 'note';
      noteId: number;
      book: SearchBookRef;
      page: number | null;
      /** Titre de la note, avec marques si le mot y figure. */
      title: string;
      /** Extrait du passage trouvé (vide si seul le titre correspond). */
      excerpt: string;
      /** L'extrait vient d'un passage exact. */
      fromPassage: boolean;
    }
  /** Un passage sans note (session en cours de lecture ou note supprimée). */
  | {
      kind: 'passage';
      passageId: number;
      book: SearchBookRef;
      page: number | null;
      excerpt: string;
      /** Session encore ouverte : le passage s'y trouve. */
      activeSessionId: number | null;
    }
  /** Un commentaire personnel, sur une note ou sur une session. */
  | {
      kind: 'comment';
      source: 'note' | 'session';
      refId: number;
      book: SearchBookRef;
      /** Note commentée (source `note`). */
      noteId: number | null;
      /** Titre de la note, ou « Session 02 ». */
      context: string;
      excerpt: string;
    }
  | { kind: 'book'; book: SearchBookRef; title: string; author: string | null };

export type SearchResponse = {
  results: SearchResult[];
  counts: Record<SearchType, number>;
};
