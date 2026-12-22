// Image de travail et export de l'éditeur (écran 4).

/** Côté long maximal de l'image de travail (affichage et envoi). */
const MAX_SIDE = 2_000;
const JPEG_QUALITY = 0.85;

/** Surligneur : jaune opaque sur un calque, composé à 45 % en « multiply ». */
export const HIGHLIGHT_COLOR = 'rgb(255, 230, 0)';
export const HIGHLIGHT_ALPHA = 0.45;
/** Épaisseur du trait : 3,5 % de la largeur de l'image. */
export const BRUSH_RATIO = 0.035;

export type Point = { x: number; y: number };
export type Stroke = Point[];
/** Rectangle en pixels de l'image de travail. */
export type Rect = { x: number; y: number; width: number; height: number };

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  try {
    // Orientation EXIF appliquée : la photo d'un téléphone arrive dans le bon sens.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  } catch {
    // Repli pour les navigateurs sans createImageBitmap complet : <img> applique l'EXIF lui-même.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      await img.decode();
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/** Charge la photo et la réduit à 2 000 px sur le côté long : c'est l'image de travail. */
export async function loadWorkingImage(file: Blob): Promise<HTMLCanvasElement> {
  const decoded = await decode(file);
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(decoded.width, decoded.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(decoded.width * scale);
    canvas.height = Math.round(decoded.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas indisponible.');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    decoded.close();
  }
}

/** Dessine les traits (opaques) sur un contexte ; la transparence est appliquée à la composition. */
export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: Stroke[], brush: number): void {
  ctx.strokeStyle = HIGHLIGHT_COLOR;
  ctx.fillStyle = HIGHLIGHT_COLOR;
  ctx.lineWidth = brush;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const stroke of strokes) {
    const [first, ...rest] = stroke;
    if (!first) continue;
    if (rest.length === 0) {
      ctx.beginPath();
      ctx.arc(first.x, first.y, brush / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(first.x, first.y);
    for (const point of rest) ctx.lineTo(point.x, point.y);
    ctx.stroke();
  }
}

export const brushFor = (image: { width: number }): number => Math.max(8, image.width * BRUSH_RATIO);

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Export de l’image impossible.'))),
      'image/jpeg',
      JPEG_QUALITY,
    );
  });
}

/**
 * Image envoyée : recadrage, puis image de travail et surlignage composé
 * (jaune à 45 % en « multiply », le texte reste lisible pour l'IA). JPEG 0,85.
 */
export async function exportEdited(input: { image: HTMLCanvasElement; strokes: Stroke[]; crop: Rect | null }): Promise<Blob> {
  const { image, strokes } = input;
  const crop = input.crop ?? { x: 0, y: 0, width: image.width, height: image.height };
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(crop.width));
  out.height = Math.max(1, Math.round(crop.height));
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible.');
  ctx.drawImage(image, -crop.x, -crop.y);

  if (strokes.length > 0) {
    const layer = document.createElement('canvas');
    layer.width = image.width;
    layer.height = image.height;
    const layerCtx = layer.getContext('2d');
    if (!layerCtx) throw new Error('Canvas indisponible.');
    drawStrokes(layerCtx, strokes, brushFor(image));
    ctx.globalAlpha = HIGHLIGHT_ALPHA;
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(layer, -crop.x, -crop.y);
  }
  return toBlob(out);
}
