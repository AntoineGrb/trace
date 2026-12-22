import { rmSync } from 'node:fs';
import path from 'node:path';
import { MAX_UPLOAD_BYTES } from '@trace/shared';
import type { FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { HttpError } from '../http.js';

// Photos temporaires des captures, dans DATA_DIR/uploads/<captureId>.<ext>.
// `captures.image_path` ne stocke que le nom du fichier.

export type ImageMime = 'image/jpeg' | 'image/png';

export type UploadedImage = { buffer: Buffer; mime: ImageMime };

export const uploadFilePath = (fileName: string): string => path.join(config.paths.uploads, fileName);

export const uploadFileName = (captureId: number, mime: ImageMime): string =>
  `${captureId}.${mime === 'image/png' ? 'png' : 'jpg'}`;

export const mimeOfFile = (fileName: string): ImageMime => (fileName.endsWith('.png') ? 'image/png' : 'image/jpeg');

/** Type réel du fichier, d'après ses premiers octets (on ne se fie pas à l'en-tête du client). */
function sniffImage(buffer: Buffer): ImageMime | null {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  return null;
}

/** Lit le champ multipart `photo` : JPEG ou PNG, 15 Mo au plus. */
export async function readPhoto(request: FastifyRequest): Promise<UploadedImage> {
  if (!request.isMultipart()) throw new HttpError(400, 'La photo doit être envoyée en multipart (champ « photo »).');

  let buffer: Buffer | undefined;
  try {
    for await (const part of request.parts()) {
      if (part.type === 'file') {
        if (part.fieldname === 'photo' && !buffer) buffer = await part.toBuffer();
        else part.file.resume();
      }
    }
  } catch (error) {
    if ((error as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') {
      throw new HttpError(413, `La photo dépasse ${MAX_UPLOAD_BYTES / 1024 / 1024} Mo.`);
    }
    throw error;
  }

  if (!buffer) throw new HttpError(400, 'Aucune photo reçue (champ « photo »).');
  const mime = sniffImage(buffer);
  if (!mime) throw new HttpError(415, 'Format non pris en charge : JPEG ou PNG uniquement.');
  return { buffer, mime };
}

/** Supprime une photo ; sans erreur si elle n'existe plus. */
export function removeUpload(fileName: string | null): void {
  if (fileName) rmSync(uploadFilePath(fileName), { force: true });
}
