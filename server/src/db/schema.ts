import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Les 8 tables du cadrage, avec les ajouts du plan d'implémentation (§ 3).
// Toutes les dates sont des entiers en millisecondes.

const createdAt = () =>
  integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date());

export const books = sqliteTable('books', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  title: text('title').notNull(),
  author: text('author'),
  year: integer('year'),
  /** URL d'origine Open Library. */
  coverUrl: text('cover_url'),
  /** Fichier local dans DATA_DIR/covers. */
  coverPath: text('cover_path'),
  openLibraryId: text('open_library_id'),
  createdAt: createdAt(),
});

export const readingSessions = sqliteTable(
  'reading_sessions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    bookId: integer('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    startedAt: integer('started_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
    endedAt: integer('ended_at', { mode: 'timestamp_ms' }),
    status: text('status', { enum: ['active', 'consolidating', 'closed'] })
      .notNull()
      .default('active'),
    comment: text('comment'),
    consolidationStep: text('consolidation_step', { enum: ['notes', 'synthesis'] }),
    error: text('error'),
  },
  (table) => [
    index('reading_sessions_book_idx').on(table.bookId),
    index('reading_sessions_status_idx').on(table.status),
  ],
);

export const captures = sqliteTable(
  'captures',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    sessionId: integer('session_id')
      .notNull()
      .references(() => readingSessions.id, { onDelete: 'cascade' }),
    /** Ordre dans la session. */
    position: integer('position').notNull(),
    kind: text('kind', { enum: ['photo', 'text'] }).notNull(),
    /** Photo temporaire, supprimée après extraction réussie. */
    imagePath: text('image_path'),
    status: text('status', { enum: ['uploaded', 'processing', 'done', 'error'] })
      .notNull()
      .default('uploaded'),
    /** Message lisible en français. */
    error: text('error'),
    errorKind: text('error_kind', { enum: ['illegible', 'technical'] }),
    /** Remarque de lisibilité de l'IA. */
    aiRemark: text('ai_remark'),
    attempts: integer('attempts').notNull().default(0),
    promptVersion: text('prompt_version'),
    createdAt: createdAt(),
    processedAt: integer('processed_at', { mode: 'timestamp_ms' }),
  },
  (table) => [
    index('captures_session_position_idx').on(table.sessionId, table.position),
    index('captures_status_created_idx').on(table.status, table.createdAt),
  ],
);

export const passages = sqliteTable(
  'passages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    captureId: integer('capture_id')
      .notNull()
      .references(() => captures.id, { onDelete: 'cascade' }),
    bookId: integer('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    /** Ordre dans la capture. */
    position: integer('position').notNull(),
    text: text('text').notNull(),
    page: integer('page'),
    unclear: integer('unclear', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [
    index('passages_capture_idx').on(table.captureId),
    index('passages_book_idx').on(table.bookId),
  ],
);

export const notes = sqliteTable(
  'notes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    bookId: integer('book_id')
      .notNull()
      .references(() => books.id, { onDelete: 'cascade' }),
    /** Session de création. */
    sessionId: integer('session_id').references(() => readingSessions.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    reformulation: text('reformulation').notNull(),
    comment: text('comment'),
    /** Une note modifiée à la main n'est plus jamais réécrite par l'IA. */
    userEdited: integer('user_edited', { mode: 'boolean' }).notNull().default(false),
    promptVersion: text('prompt_version'),
    createdAt: createdAt(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index('notes_book_idx').on(table.bookId),
    index('notes_session_idx').on(table.sessionId),
  ],
);

export const notePassages = sqliteTable(
  'note_passages',
  {
    noteId: integer('note_id')
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    passageId: integer('passage_id')
      .notNull()
      .references(() => passages.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.noteId, table.passageId] }),
    index('note_passages_passage_idx').on(table.passageId),
  ],
);

export const bookSyntheses = sqliteTable('book_syntheses', {
  bookId: integer('book_id')
    .primaryKey()
    .references(() => books.id, { onDelete: 'cascade' }),
  summary: text('summary').notNull(),
  keyIdeas: text('key_ideas', { mode: 'json' }).$type<string[]>().notNull(),
  notesCount: integer('notes_count').notNull(),
  generatedAt: integer('generated_at', { mode: 'timestamp_ms' }).notNull(),
  promptVersion: text('prompt_version').notNull(),
});

export type RelatedConcept = { name: string; description: string };

export const bookFurther = sqliteTable('book_further', {
  bookId: integer('book_id')
    .primaryKey()
    .references(() => books.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ['pending', 'processing', 'done', 'error'] })
    .notNull()
    .default('pending'),
  /** Repère court du bloc Contexte (ex. « 1637 »). */
  headline: text('headline'),
  context: text('context'),
  relatedConcepts: text('related_concepts', { mode: 'json' }).$type<RelatedConcept[]>(),
  critiques: text('critiques', { mode: 'json' }).$type<string[]>(),
  questions: text('questions', { mode: 'json' }).$type<string[]>(),
  error: text('error'),
  /** Modifié à la main depuis la dernière génération : régénérer demande confirmation. */
  userEdited: integer('user_edited', { mode: 'boolean' }).notNull().default(false),
  /** Date de la demande de génération : ordre de la file du worker. */
  requestedAt: integer('requested_at', { mode: 'timestamp_ms' }),
  generatedAt: integer('generated_at', { mode: 'timestamp_ms' }),
  promptVersion: text('prompt_version'),
});
