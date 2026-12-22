CREATE TABLE `book_further` (
	`book_id` integer PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`headline` text,
	`context` text,
	`related_concepts` text,
	`critiques` text,
	`questions` text,
	`error` text,
	`generated_at` integer,
	`prompt_version` text,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `book_syntheses` (
	`book_id` integer PRIMARY KEY NOT NULL,
	`summary` text NOT NULL,
	`key_ideas` text NOT NULL,
	`notes_count` integer NOT NULL,
	`generated_at` integer NOT NULL,
	`prompt_version` text NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `books` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`author` text,
	`year` integer,
	`cover_url` text,
	`cover_path` text,
	`open_library_id` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `captures` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`session_id` integer NOT NULL,
	`position` integer NOT NULL,
	`kind` text NOT NULL,
	`image_path` text,
	`status` text DEFAULT 'uploaded' NOT NULL,
	`error` text,
	`error_kind` text,
	`ai_remark` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`prompt_version` text,
	`created_at` integer NOT NULL,
	`processed_at` integer,
	FOREIGN KEY (`session_id`) REFERENCES `reading_sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `captures_session_position_idx` ON `captures` (`session_id`,`position`);--> statement-breakpoint
CREATE INDEX `captures_status_created_idx` ON `captures` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `note_passages` (
	`note_id` integer NOT NULL,
	`passage_id` integer NOT NULL,
	PRIMARY KEY(`note_id`, `passage_id`),
	FOREIGN KEY (`note_id`) REFERENCES `notes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`passage_id`) REFERENCES `passages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `note_passages_passage_idx` ON `note_passages` (`passage_id`);--> statement-breakpoint
CREATE TABLE `notes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`book_id` integer NOT NULL,
	`session_id` integer,
	`title` text NOT NULL,
	`reformulation` text NOT NULL,
	`comment` text,
	`user_edited` integer DEFAULT false NOT NULL,
	`prompt_version` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `reading_sessions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `notes_book_idx` ON `notes` (`book_id`);--> statement-breakpoint
CREATE INDEX `notes_session_idx` ON `notes` (`session_id`);--> statement-breakpoint
CREATE TABLE `passages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`capture_id` integer NOT NULL,
	`book_id` integer NOT NULL,
	`position` integer NOT NULL,
	`text` text NOT NULL,
	`page` integer,
	`unclear` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`capture_id`) REFERENCES `captures`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `passages_capture_idx` ON `passages` (`capture_id`);--> statement-breakpoint
CREATE INDEX `passages_book_idx` ON `passages` (`book_id`);--> statement-breakpoint
CREATE TABLE `reading_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`book_id` integer NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`status` text DEFAULT 'active' NOT NULL,
	`comment` text,
	`consolidation_step` text,
	`error` text,
	FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `reading_sessions_book_idx` ON `reading_sessions` (`book_id`);--> statement-breakpoint
CREATE INDEX `reading_sessions_status_idx` ON `reading_sessions` (`status`);