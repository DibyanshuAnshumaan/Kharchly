// A payment screenshot shared to Kharchly from another app. Android hands it to the service worker (src/sw.js), which
// puts it aside on this phone and opens the app. It is taken out here, and deleted at once.
import { typedToPaise, type Paise } from './money.ts';

export const SHELF = 'kharchly-shared';
export interface Shared { files: File[]; text: string }
export async function takeShared(): Promise<Shared | null> {
  if (typeof caches === 'undefined' || !(await caches.has(SHELF))) return null;
  const shelf = await caches.open(SHELF), out: Shared = { files: [], text: '' };
  for (const key of await shelf.keys()) {
    const got = await shelf.match(key); if (!got) continue;
    if (key.url.endsWith('/text')) out.text = (await got.text()).slice(0, 2000);
    else { const b = await got.blob(); out.files.push(new File([b], 'shared', { type: b.type })); }
  }
  await caches.delete(SHELF);
  return out.files.length || out.text ? out : null;
}
/** The amount named in shared text. Null when there is none, or more than one that could be meant. */
export function amountIn(text: string): Paise | null {
  const found = [...text.matchAll(/(?:₹|\brs\.?|\binr)\s*(\d[\d,]*(?:\.\d{1,2})?)(?!\d)/gi)].map((m) => typedToPaise(m[1]!.replace(/,/g, ''))).filter((p) => p > 0 && p < 1e10);
  return new Set(found).size === 1 ? found[0]! : null;
}
