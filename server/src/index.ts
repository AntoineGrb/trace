import { buildApp } from './app.js';
import { config } from './config.js';
import { initDatabase, sqlite } from './db/client.js';
import { startWorker } from './worker/loop.js';

const resumed = initDatabase();
const app = await buildApp();

if (resumed.captures || resumed.further) {
  app.log.info(resumed, 'Reprise après arrêt : jobs remis en file');
}

const worker = startWorker(app.log.child({ module: 'worker' }));

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info(`${signal} reçu, arrêt en cours`);
  await worker.stop();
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
  await worker.stop();
  sqlite.close();
  process.exit(1);
}
