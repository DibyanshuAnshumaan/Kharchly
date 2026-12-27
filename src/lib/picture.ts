import { newId } from './store.ts';
import type { Fresh } from './receipts.ts';

/** What went wrong, in words for the person. */
export class PictureError extends Error {}
const UNREADABLE = "Kharchly can't open that file. Choose a photo or a screenshot.", BIG = 'That picture is too big. Choose a smaller one.';
const SMALL = 200;
/** Longest side of what is kept. A phone with little memory keeps a little less. */
const longest = (): number => (((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 2 ? 1800 : 2400);

const open = (url: string): Promise<HTMLImageElement> => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new PictureError(UNREADABLE)); i.src = url; });
/** Draws it anew from its pixels alone, so where and when a photo was taken isn't kept, and nothing hidden in a file survives. */
function drawn(from: CanvasImageSource, w: number, h: number, most: number, quality: number, cut = false): Promise<Blob> {
  const by = Math.min(1, most / (cut ? Math.min(w, h) : Math.max(w, h)));
  const c = document.createElement('canvas');
  // A small copy shows the top of a tall receipt instead of a thin strip.
  c.width = Math.max(1, Math.round(w * by)); c.height = Math.max(1, Math.round((cut ? Math.min(h, w * 1.3) : h) * by));
  const pen = c.getContext('2d', { alpha: false });
  if (!pen) throw new PictureError(UNREADABLE);
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, c.width, c.height);
  pen.imageSmoothingQuality = 'high'; pen.drawImage(from, 0, 0, Math.round(w * by), Math.round(h * by));
  return new Promise((ok, no) => c.toBlob((b) => { c.width = c.height = 0; b ? ok(b) : no(new PictureError(UNREADABLE)); }, 'image/jpeg', quality)); // emptied at once: a small phone needs the memory back
}
/** Makes a chosen file small enough to keep, with a tiny copy for lists. Everything happens on this phone. */
export async function takePicture(file: File): Promise<Fresh> {
  if (file.size > 80_000_000) throw new PictureError(BIG);
  if (file.type && !file.type.startsWith('image/')) throw new PictureError(UNREADABLE);
  const url = URL.createObjectURL(file);
  try {
    const i = await open(url), w = i.naturalWidth, h = i.naturalHeight;
    if (!w || !h) throw new PictureError(UNREADABLE);
    // Asked before anything is unpacked: a small file can unpack into more than the phone's memory.
    if (w > 30_000 || h > 30_000 || w * h > 110_000_000) throw new PictureError(BIG);
    const full = await drawn(i, w, h, longest(), 0.74);
    return { id: newId(), full, small: await drawn(i, w, h, SMALL, 0.7, true) };
  } finally { URL.revokeObjectURL(url); }
}
