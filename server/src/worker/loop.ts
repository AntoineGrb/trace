import type { FastifyBaseLogger } from 'fastify';
import { runNextConsolidation } from './consolidation.js';
import { runNextExtraction } from './extraction.js';
import { runNextFurther } from './further.js';
import { purgeOldErrorImages } from './purge.js';
import { runNextSynthesis } from './synthesis.js';

const IDLE_DELAY_MS = 1_000;
const PURGE_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Boucle unique du worker IA, dans le processus du serveur : un seul job à la
 * fois, par ordre de priorité : extraction, consolidation, synthèse du livre,
 * puis « Plus loin ».
 * La file est la base elle-même.
 */
export function startWorker(log: FastifyBaseLogger): { stop: () => Promise<void> } {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let current: Promise<void> = Promise.resolve();
  let lastPurgeAt = 0;

  /** Exécute au plus un job ; renvoie true si un job a tourné. */
  async function runOneJob(): Promise<boolean> {
    if (Date.now() - lastPurgeAt >= PURGE_INTERVAL_MS) {
      lastPurgeAt = Date.now();
      purgeOldErrorImages(log);
    }
    return (
      (await runNextExtraction(log)) ||
      (await runNextConsolidation(log)) ||
      (await runNextSynthesis(log)) ||
      (await runNextFurther(log))
    );
  }

  function schedule(delay: number): void {
    if (stopped) return;
    timer = setTimeout(() => {
      current = runOneJob()
        .catch((error: unknown) => {
          log.error({ err: error }, 'Worker : erreur inattendue');
          return false;
        })
        .then((didWork) => schedule(didWork ? 0 : IDLE_DELAY_MS));
    }, delay);
  }

  schedule(0);
  log.info('Worker IA démarré');

  return {
    async stop() {
      stopped = true;
      clearTimeout(timer);
      // Un appel IA en cours n'est pas attendu indéfiniment : au redémarrage,
      // la capture restée en `processing` est remise en file.
      await Promise.race([current, new Promise((resolve) => setTimeout(resolve, 2_000))]);
    },
  };
}
