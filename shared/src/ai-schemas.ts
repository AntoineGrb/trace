import { z } from 'zod';

// Schémas Zod des sorties de l'IA. Ils servent à la fois à typer, à valider
// la réponse côté serveur et à générer le schéma JSON envoyé au modèle
// (sortie structurée). Les `describe` sont transmis au modèle.

/** Traitement 1 : extraction des passages d'une photo de page. */
export const extractionOutputSchema = z.object({
  legibility: z
    .enum(['good', 'partial', 'unreadable'])
    .describe('Lisibilité globale de la zone utile : good, partial ou unreadable.'),
  remark: z
    .string()
    .nullable()
    .describe('Une phrase courte en français sur la lisibilité, ou null si rien à signaler.'),
  highlightDetected: z
    .boolean()
    .describe('true si du surlignage (feutre ou surligneur jaune numérique) est visible.'),
  passages: z
    .array(
      z.object({
        text: z.string().min(1).describe('Le passage recopié mot pour mot.'),
        page: z
          .number()
          .int()
          .nullable()
          .describe('Numéro de page imprimé et lisible sur la page du passage, sinon null.'),
        unclear: z
          .boolean()
          .describe('true si le passage est coupé ou en partie illisible.'),
      }),
    )
    .describe('Les passages extraits, dans l’ordre de lecture.'),
});
export type ExtractionOutput = z.infer<typeof extractionOutputSchema>;
