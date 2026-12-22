-- Index de recherche plein texte (FTS5), synchronisé par triggers.
-- Drizzle ne modélise pas les tables virtuelles : migration écrite à la main.
-- kind : 'book' | 'note' | 'passage' | 'session_comment' | 'note_comment'
CREATE VIRTUAL TABLE `search_index` USING fts5(
  kind UNINDEXED,
  ref_id UNINDEXED,
  book_id UNINDEXED,
  title,
  body,
  tokenize = 'unicode61 remove_diacritics 2'
);
--> statement-breakpoint

-- Livres : titre.
CREATE TRIGGER `books_search_ai` AFTER INSERT ON `books` BEGIN
  INSERT INTO search_index (kind, ref_id, book_id, title, body) VALUES ('book', new.id, new.id, new.title, '');
END;
--> statement-breakpoint
CREATE TRIGGER `books_search_au` AFTER UPDATE OF title ON `books` BEGIN
  UPDATE search_index SET title = new.title WHERE kind = 'book' AND ref_id = new.id;
END;
--> statement-breakpoint
CREATE TRIGGER `books_search_ad` AFTER DELETE ON `books` BEGIN
  DELETE FROM search_index WHERE kind = 'book' AND ref_id = old.id;
END;
--> statement-breakpoint

-- Notes : titre + reformulation (kind 'note') et commentaire (kind 'note_comment').
CREATE TRIGGER `notes_search_ai` AFTER INSERT ON `notes` BEGIN
  INSERT INTO search_index (kind, ref_id, book_id, title, body) VALUES ('note', new.id, new.book_id, new.title, new.reformulation);
  INSERT INTO search_index (kind, ref_id, book_id, title, body)
    SELECT 'note_comment', new.id, new.book_id, new.title, new.comment
    WHERE new.comment IS NOT NULL AND trim(new.comment) <> '';
END;
--> statement-breakpoint
CREATE TRIGGER `notes_search_au` AFTER UPDATE OF title, reformulation, comment ON `notes` BEGIN
  UPDATE search_index SET title = new.title, body = new.reformulation WHERE kind = 'note' AND ref_id = new.id;
  DELETE FROM search_index WHERE kind = 'note_comment' AND ref_id = new.id;
  INSERT INTO search_index (kind, ref_id, book_id, title, body)
    SELECT 'note_comment', new.id, new.book_id, new.title, new.comment
    WHERE new.comment IS NOT NULL AND trim(new.comment) <> '';
END;
--> statement-breakpoint
CREATE TRIGGER `notes_search_ad` AFTER DELETE ON `notes` BEGIN
  DELETE FROM search_index WHERE kind IN ('note', 'note_comment') AND ref_id = old.id;
END;
--> statement-breakpoint

-- Passages : texte exact.
CREATE TRIGGER `passages_search_ai` AFTER INSERT ON `passages` BEGIN
  INSERT INTO search_index (kind, ref_id, book_id, title, body) VALUES ('passage', new.id, new.book_id, '', new.text);
END;
--> statement-breakpoint
CREATE TRIGGER `passages_search_au` AFTER UPDATE OF text ON `passages` BEGIN
  UPDATE search_index SET body = new.text WHERE kind = 'passage' AND ref_id = new.id;
END;
--> statement-breakpoint
CREATE TRIGGER `passages_search_ad` AFTER DELETE ON `passages` BEGIN
  DELETE FROM search_index WHERE kind = 'passage' AND ref_id = old.id;
END;
--> statement-breakpoint

-- Commentaires de session.
CREATE TRIGGER `sessions_search_ai` AFTER INSERT ON `reading_sessions` BEGIN
  INSERT INTO search_index (kind, ref_id, book_id, title, body)
    SELECT 'session_comment', new.id, new.book_id, '', new.comment
    WHERE new.comment IS NOT NULL AND trim(new.comment) <> '';
END;
--> statement-breakpoint
CREATE TRIGGER `sessions_search_au` AFTER UPDATE OF comment ON `reading_sessions` BEGIN
  DELETE FROM search_index WHERE kind = 'session_comment' AND ref_id = new.id;
  INSERT INTO search_index (kind, ref_id, book_id, title, body)
    SELECT 'session_comment', new.id, new.book_id, '', new.comment
    WHERE new.comment IS NOT NULL AND trim(new.comment) <> '';
END;
--> statement-breakpoint
CREATE TRIGGER `sessions_search_ad` AFTER DELETE ON `reading_sessions` BEGIN
  DELETE FROM search_index WHERE kind = 'session_comment' AND ref_id = old.id;
END;
