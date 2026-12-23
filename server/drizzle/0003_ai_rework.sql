-- Refonte IA : contexte des passages, analyse des notes, synthèse du livre
-- (recherches web, si ISBN) séparée des points clés tirés des notes.
-- Retouchée à la main : drizzle-kit ne sait pas reprendre les idées clés existantes.

-- Points clés des notes : nouvelle table, reprise des idées clés existantes.
CREATE TABLE `book_key_ideas` (
	`book_id` integer PRIMARY KEY NOT NULL,
	`ideas` text NOT NULL,
	`notes_count` integer NOT NULL,
	`generated_at` integer NOT NULL,
	`prompt_version` text NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `book_key_ideas` (`book_id`, `ideas`, `notes_count`, `generated_at`, `prompt_version`)
  SELECT `book_id`, `key_ideas`, `notes_count`, `generated_at`, `prompt_version` FROM `book_syntheses`;
--> statement-breakpoint

-- Synthèse du livre : nouvelle forme, l'ancien résumé (tiré des notes) n'est pas repris.
DROP TABLE `book_syntheses`;
--> statement-breakpoint
CREATE TABLE `book_syntheses` (
	`book_id` integer PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`summary` text,
	`context` text,
	`themes` text,
	`sources` text,
	`reason` text,
	`error` text,
	`requested_at` integer,
	`generated_at` integer,
	`prompt_version` text,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `books` ADD `isbn` text;
--> statement-breakpoint
ALTER TABLE `notes` ADD `analysis` text;
--> statement-breakpoint
ALTER TABLE `notes` ADD `analysis_prompt_version` text;
--> statement-breakpoint
ALTER TABLE `passages` ADD `context_before` text;
--> statement-breakpoint
ALTER TABLE `passages` ADD `context_after` text;
--> statement-breakpoint

-- Sessions arrêtées à l'ancienne étape « synthesis » : notes faites, reste l'analyse.
UPDATE `reading_sessions` SET `consolidation_step` = 'analysis' WHERE `consolidation_step` = 'synthesis';
