// Sauvegarde de la base : `npm run backup` en local, `node server/dist/scripts/backup.js`
// dans le conteneur (tâche cron quotidienne sur l'hôte, voir le guide de déploiement).
// Copie cohérente via l'API de sauvegarde de SQLite (le serveur peut tourner pendant
// ce temps), dans DATA_DIR/backups/trace-AAAA-MM-JJ.db ; les copies de plus de
// 14 jours sont supprimées.

import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from '../config.js';

const RETENTION_DAYS = 14;
const FILE_PATTERN = /^trace-(\d{4})-(\d{2})-(\d{2})\.db$/;

const pad = (n: number): string => String(n).padStart(2, '0');
const today = new Date();
const stamp = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

mkdirSync(config.paths.backups, { recursive: true });
const target = path.join(config.paths.backups, `trace-${stamp}.db`);
const temporary = `${target}.partial`;

const source = new Database(config.paths.database, { readonly: true, fileMustExist: true });
try {
  rmSync(temporary, { force: true });
  await source.backup(temporary);
  // Une sauvegarde du même jour est remplacée ; le renommage évite de laisser
  // une copie incomplète si l'opération est interrompue.
  renameSync(temporary, target);
} finally {
  source.close();
}

const sizeKb = Math.round(statSync(target).size / 1024);
console.log(`Sauvegarde écrite : ${target} (${sizeKb} Ko)`);

// Rotation : la date est lue dans le nom du fichier.
const limit = new Date(today.getFullYear(), today.getMonth(), today.getDate() - RETENTION_DAYS);
for (const name of readdirSync(config.paths.backups)) {
  const match = FILE_PATTERN.exec(name);
  if (!match) continue;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (date < limit) {
    rmSync(path.join(config.paths.backups, name), { force: true });
    console.log(`Ancienne sauvegarde supprimée : ${name}`);
  }
}
