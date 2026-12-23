-- Fin de la refonte IA : la reformulation des notes disparaît (le passage exact
-- est le contenu principal, l'analyse est dépliable). Les colonnes key_ideas et
-- notes_count de book_syntheses ont déjà disparu avec la table (0003).
-- Les triggers de recherche qui lisent `reformulation` sont recréés sans elle :
-- une note n'est plus trouvée que par son titre (ses passages ont leur propre entrée).
DROP TRIGGER `notes_search_ai`;
--> statement-breakpoint
DROP TRIGGER `notes_search_au`;
--> statement-breakpoint
ALTER TABLE `notes` DROP COLUMN `reformulation`;
--> statement-breakpoint
CREATE TRIGGER `notes_search_ai` AFTER INSERT ON `notes` BEGIN
  INSERT INTO search_index (kind, ref_id, book_id, title, body) VALUES ('note', new.id, new.book_id, new.title, '');
  INSERT INTO search_index (kind, ref_id, book_id, title, body)
    SELECT 'note_comment', new.id, new.book_id, new.title, new.comment
    WHERE new.comment IS NOT NULL AND trim(new.comment) <> '';
END;
--> statement-breakpoint
CREATE TRIGGER `notes_search_au` AFTER UPDATE OF title, comment ON `notes` BEGIN
  UPDATE search_index SET title = new.title WHERE kind = 'note' AND ref_id = new.id;
  DELETE FROM search_index WHERE kind = 'note_comment' AND ref_id = new.id;
  INSERT INTO search_index (kind, ref_id, book_id, title, body)
    SELECT 'note_comment', new.id, new.book_id, new.title, new.comment
    WHERE new.comment IS NOT NULL AND trim(new.comment) <> '';
END;
--> statement-breakpoint
UPDATE search_index SET body = '' WHERE kind = 'note';
