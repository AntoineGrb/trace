import { mkdirSync } from 'node:fs';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { config } from '../config.js';
import * as schema from './schema.js';

for (const dir of [config.paths.data, config.paths.uploads, config.paths.covers, config.paths.backups]) {
  mkdirSync(dir, { recursive: true });
}

export const sqlite = new Database(config.paths.database);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('busy_timeout = 5000');

export const db = drizzle(sqlite, { schema });
export type Db = typeof db;

/**
 * Applique les migrations, puis remet en file ce qu'un arrêt brutal a laissé
 * en cours de traitement. Renvoie le nombre de jobs repris.
 */
export function initDatabase(): { captures: number; further: number } {
  migrate(db, { migrationsFolder: config.paths.migrations });

  const capturesResumed = db
    .update(schema.captures)
    .set({ status: 'uploaded' })
    .where(eq(schema.captures.status, 'processing'))
    .run().changes;

  const furtherResumed = db
    .update(schema.bookFurther)
    .set({ status: 'pending' })
    .where(eq(schema.bookFurther.status, 'processing'))
    .run().changes;

  return { captures: capturesResumed, further: furtherResumed };
}
