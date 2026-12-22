import {
  updateNoteBodySchema,
  updatePassageBodySchema,
  type NoteDto,
  type NotesResponse,
  type PassageDto,
} from '@trace/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { db } from '../db/client.js';
import { listBookNotes } from '../db/queries.js';
import { notes, passages } from '../db/schema.js';
import { notFound, parseBody, parseId } from '../http.js';
import { getBookOr404 } from './books.js';

function getNoteOr404(id: number) {
  const note = db.select().from(notes).where(eq(notes.id, id)).get();
  if (!note) throw notFound('Note');
  return note;
}

function noteDto(bookId: number, noteId: number): NoteDto {
  const note = listBookNotes(bookId).find((candidate) => candidate.id === noteId);
  if (!note) throw notFound('Note');
  return note;
}

export async function noteRoutes(app: FastifyInstance): Promise<void> {
  // Notes du livre, dans l'ordre des pages, avec leurs passages exacts.
  app.get('/api/books/:id/notes', async (request): Promise<NotesResponse> => {
    const book = getBookOr404(parseId(request.params));
    return { notes: listBookNotes(book.id) };
  });

  // Une note dont le titre ou la reformulation change n'est plus jamais réécrite
  // par l'IA. Le seul commentaire ne compte pas comme une modification du texte.
  app.patch('/api/notes/:id', async (request): Promise<NoteDto> => {
    const note = getNoteOr404(parseId(request.params));
    const body = parseBody(updateNoteBodySchema, request.body);

    const textChanged =
      (body.title !== undefined && body.title !== note.title) ||
      (body.reformulation !== undefined && body.reformulation !== note.reformulation);
    const commentChanged = body.comment !== undefined && body.comment !== note.comment;

    if (textChanged || commentChanged) {
      db.update(notes)
        .set({
          ...body,
          userEdited: note.userEdited || textChanged,
          updatedAt: new Date(),
        })
        .where(eq(notes.id, note.id))
        .run();
    }
    return noteDto(note.bookId, note.id);
  });

  // Les passages restent dans le livre (et dans la recherche) ; seule la note disparaît.
  app.delete('/api/notes/:id', async (request, reply) => {
    const note = getNoteOr404(parseId(request.params));
    db.delete(notes).where(eq(notes.id, note.id)).run();
    return reply.code(204).send();
  });

  // Correction d'un passage mal lu (texte, page).
  app.patch('/api/passages/:id', async (request): Promise<PassageDto> => {
    const id = parseId(request.params);
    const body = parseBody(updatePassageBodySchema, request.body);
    const passage = db.select().from(passages).where(eq(passages.id, id)).get();
    if (!passage) throw notFound('Passage');

    const updated =
      Object.keys(body).length > 0
        ? db.update(passages).set(body).where(eq(passages.id, id)).returning().get()
        : passage;
    return { id: updated.id, text: updated.text, page: updated.page, unclear: updated.unclear };
  });
}
