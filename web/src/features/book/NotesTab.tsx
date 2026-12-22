import type { NoteDto, PassageDto } from '@trace/shared';
import { useEffect, useRef, useState } from 'react';
import { useBookNotes } from '../../api/notes';
import { Card } from '../../components/Card';
import { MonoLabel } from '../../components/MonoLabel';
import { Spinner } from '../../components/Spinner';
import { plural } from '../../lib/format';
import { NoteCard } from './NoteCard';
import { NoteEditSheet } from './NoteEditSheet';
import styles from './NotesTab.module.css';
import { PassageEditSheet } from './PassageEditSheet';

/** Onglet Notes (6b) : notes dans l'ordre des pages. `focusNoteId` : note à montrer en arrivant. */
export function NotesTab({ bookId, focusNoteId }: { bookId: number; focusNoteId: number | null }) {
  const query = useBookNotes(bookId);
  const [editingNote, setEditingNote] = useState<NoteDto | null>(null);
  const [editingPassage, setEditingPassage] = useState<PassageDto | null>(null);
  const scrolledTo = useRef<number | null>(null);

  // Arrivée depuis l'écran 5 (ou la recherche) : défilement jusqu'à la note.
  useEffect(() => {
    if (!focusNoteId || !query.data || scrolledTo.current === focusNoteId) return;
    scrolledTo.current = focusNoteId;
    document.getElementById(`note-${focusNoteId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focusNoteId, query.data]);

  if (query.isPending) {
    return (
      <div className={styles.loading}>
        <Spinner size={24} label="Chargement des notes" />
      </div>
    );
  }
  if (query.isError) return <p className={styles.error}>{query.error.message}</p>;

  const notes = query.data.notes;
  if (notes.length === 0) {
    return (
      <Card>
        <p className={styles.muted}>Tes notes apparaîtront ici après ta première session.</p>
      </Card>
    );
  }

  return (
    <>
      <MonoLabel className={styles.label}>{plural(notes.length, 'note')} · dans l’ordre des pages</MonoLabel>
      <ul className={styles.list}>
        {notes.map((note) => (
          <li key={note.id} id={`note-${note.id}`} className={styles.item}>
            <NoteCard
              note={note}
              highlighted={note.id === focusNoteId}
              onEdit={() => setEditingNote(note)}
              onEditPassage={setEditingPassage}
            />
          </li>
        ))}
      </ul>

      <NoteEditSheet bookId={bookId} note={editingNote} onClose={() => setEditingNote(null)} />
      <PassageEditSheet bookId={bookId} passage={editingPassage} onClose={() => setEditingPassage(null)} />
    </>
  );
}
