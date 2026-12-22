import { buildApp } from './app.js';
import { config } from './config.js';
import { initDatabase, sqlite } from './db/client.js';

const resumed = initDatabase();
const app = await buildApp();

if (resumed.captures || resumed.further) {
  app.log.info(resumed, 'Reprise après arrêt : jobs remis en file');
}

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info(`${signal} reçu, arrêt en cours`);
  await app.close();
  sqlite.close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

try {
  await app.listen({ host: config.host, port: config.PORT });
} catch (error) {
  app.log.error(error);
  sqlite.close();
  process.exit(1);
}
