import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

// Racine du dépôt : ce fichier est dans server/src (dev) ou server/dist (prod).
const ROOT_DIR = path.resolve(import.meta.dirname, '..', '..');

// En local, le `.env` de la racine est chargé ici. En production (Docker),
// les variables viennent de `env_file` : il n'y a pas de `.env` dans l'image.
// Les variables déjà présentes dans l'environnement restent prioritaires.
const envFile = path.join(ROOT_DIR, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));

/** Niveau de réflexion Gemini (insensible à la casse) ; absent = défaut du modèle. */
const thinkingLevel = z
  .string()
  .trim()
  .toLowerCase()
  .optional()
  .transform((value) => (value ? value : undefined))
  .pipe(
    z.enum(['minimal', 'low', 'medium', 'high'], { error: 'doit valoir minimal, low, medium ou high' }).optional(),
  );

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production'], {
    error: 'doit valoir « development » ou « production »',
  }),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: optional,
  DATA_DIR: z.string().trim().min(1).default('/data'),
  APP_PASSWORD: z.string().min(12, 'doit faire au moins 12 caractères'),
  SESSION_SECRET: z.string().min(32, 'doit faire au moins 32 caractères (openssl rand -hex 32)'),
  AI_PROVIDER: z.enum(['gemini'], { error: 'seul « gemini » est disponible pour le moment' }).default('gemini'),
  GEMINI_API_KEY: z.string().trim().min(1, 'clé Google AI Studio requise'),
  GEMINI_MODEL: z.string().trim().min(1, 'nom exact du modèle requis (ex. copié depuis AI Studio)'),
  GEMINI_MODEL_EXTRACTION: optional,
  GEMINI_MODEL_GROUPING: optional,
  GEMINI_MODEL_ANALYSIS: optional,
  GEMINI_MODEL_KEY_IDEAS: optional,
  GEMINI_MODEL_SYNTHESIS: optional,
  GEMINI_MODEL_FURTHER: optional,
  GEMINI_THINKING: thinkingLevel,
  GEMINI_THINKING_EXTRACTION: thinkingLevel,
  GEMINI_THINKING_GROUPING: thinkingLevel,
  GEMINI_THINKING_ANALYSIS: thinkingLevel,
  GEMINI_THINKING_KEY_IDEAS: thinkingLevel,
  GEMINI_THINKING_SYNTHESIS: thinkingLevel,
  GEMINI_THINKING_FURTHER: thinkingLevel,
  OPENLIBRARY_USER_AGENT: z.string().trim().min(1).default('trace/1.0'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((issue) => `  - ${issue.path.join('.')} : ${issue.message}`);
  console.error(
    `Configuration invalide, le serveur ne démarre pas.\n${lines.join('\n')}\n` +
      'Voir .env.example pour la liste des variables.',
  );
  process.exit(1);
}

const env = parsed.data;
const dataDir = path.resolve(ROOT_DIR, env.DATA_DIR);

export const config = {
  ...env,
  isProduction: env.NODE_ENV === 'production',
  // En dev, l'API n'écoute qu'en local : Vite fait le proxy.
  host: env.HOST ?? (env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'),
  paths: {
    root: ROOT_DIR,
    data: dataDir,
    database: path.join(dataDir, 'trace.db'),
    uploads: path.join(dataDir, 'uploads'),
    covers: path.join(dataDir, 'covers'),
    backups: path.join(dataDir, 'backups'),
    migrations: path.join(ROOT_DIR, 'server', 'drizzle'),
    webDist: path.join(ROOT_DIR, 'web', 'dist'),
  },
} as const;

export type Config = typeof config;
