import { defineConfig } from 'drizzle-kit';

// Génération des migrations uniquement (`npm run db:generate`).
// Les migrations sont appliquées au démarrage du serveur, pas par drizzle-kit.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
