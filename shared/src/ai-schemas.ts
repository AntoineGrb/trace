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
        contextBefore: z
          .string()
          .describe('Le texte qui précède immédiatement le passage, recopié mot pour mot (chaîne vide s’il n’y a rien).'),
        contextAfter: z
          .string()
          .describe('Le texte qui suit immédiatement le passage, recopié mot pour mot (chaîne vide s’il n’y a rien).'),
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

/**
 * Traitement 2 : regroupement des passages d'une session en notes (une par concept).
 * Les passages sont désignés par leur id : l'IA ne recopie jamais leur texte.
 */
export const groupingOutputSchema = z.object({
  merges: z
    .array(
      z.object({
        passageIds: z
          .array(z.number().int())
          .min(2)
          .describe('Ids de passages consécutifs formant une seule phrase coupée entre deux photos, dans l’ordre.'),
      }),
    )
    .describe('Passages à recoller (liste vide s’il n’y en a pas).'),
  notes: z
    .array(
      z.object({
        existingNoteId: z
          .number()
          .int()
          .nullable()
          .describe('Id de la note existante qui reçoit ces passages, ou null pour une nouvelle note.'),
        title: z.string().min(1).describe('Titre court du concept (3 à 7 mots), sans guillemets.'),
        passageIds: z.array(z.number().int()).min(1).describe('Ids des passages rattachés à cette note.'),
      }),
    )
    .min(1)
    .describe('Les notes qui reçoivent des passages de cette session.'),
});
export type GroupingOutput = z.infer<typeof groupingOutputSchema>;

/** Analyse des notes (après le regroupement) : une analyse par note demandée. */
export const analysisOutputSchema = z.object({
  analyses: z
    .array(
      z.object({
        noteId: z.number().int().describe('Id de la note analysée.'),
        analysis: z
          .string()
          .min(1)
          .describe('L’analyse en français : deux ou trois courts paragraphes séparés par une ligne vide.'),
      }),
    )
    .describe('Une analyse par note demandée.'),
});
export type AnalysisOutput = z.infer<typeof analysisOutputSchema>;

/** Points clés des notes (après l'analyse) : régénérés en entier à partir de toutes les notes. */
export const keyIdeasOutputSchema = z.object({
  keyIdeas: z
    .array(z.string().min(1))
    .min(1)
    .max(10)
    .describe('Ce que le lecteur a retenu du livre, une phrase courte par idée.'),
});
export type KeyIdeasOutput = z.infer<typeof keyIdeasOutputSchema>;

/** Traitement 3 : synthèse du livre lui-même, à partir de recherches web. */
export const synthesisOutputSchema = z.object({
  status: z
    .enum(['ok', 'insufficient'])
    .describe('ok si le livre est identifié avec certitude et assez documenté pour une synthèse substantielle ; sinon insufficient.'),
  reason: z
    .string()
    .nullable()
    .describe('Si insufficient : une phrase en français qui dit pourquoi. Sinon null.'),
  summary: z
    .string()
    .describe('Le propos du livre en 3 à 5 phrases, au plus une expression-clé entourée de ** **. Chaîne vide si insufficient.'),
  context: z
    .string()
    .nullable()
    .describe('Contexte de parution et de pensée en 2 à 4 phrases, ou null si inconnu.'),
  themes: z
    .array(
      z.object({
        title: z.string().min(1).describe('Titre court du point (3 à 7 mots).'),
        text: z.string().min(1).describe('Le point développé en 3 à 5 phrases.'),
      }),
    )
    .max(12)
    .describe('Les principaux points abordés par le livre, dans l’ordre du livre si possible. Liste vide si insufficient.'),
});
export type SynthesisOutput = z.infer<typeof synthesisOutputSchema>;

/** Traitement 4 : « Pour aller plus loin », à la demande. */
export const furtherOutputSchema = z.object({
  context: z
    .object({
      headline: z
        .string()
        .min(1)
        .max(20)
        .describe('Repère très court affiché en très grand : une année, un lieu ou un courant (ex. « 1637 »).'),
      text: z.string().min(1).describe('Contexte du livre en 3 à 5 phrases, en français.'),
    })
    .describe('Contexte de parution et de pensée du livre.'),
  relatedConcepts: z
    .array(
      z.object({
        name: z.string().min(1).describe('Nom du concept, 1 à 3 mots.'),
        description: z.string().min(1).describe('Une phrase courte qui le définit.'),
      }),
    )
    .min(2)
    .max(6)
    .describe('Concepts liés au propos du livre.'),
  critiques: z
    .array(z.string().min(1))
    .min(1)
    .max(4)
    .describe('Objections ou limites courantes adressées aux idées du livre, une ou deux phrases chacune.'),
  questions: z
    .array(z.string().min(1))
    .min(2)
    .max(5)
    .describe('Questions de réflexion adressées au lecteur, en le tutoyant.'),
});
export type FurtherOutput = z.infer<typeof furtherOutputSchema>;
