import { useSyncExternalStore } from 'react';

/** The same sizes as the variants of these names in styles.css. */
const WIDE = '(min-width: 820px)', DESK = '(min-width: 1000px) and (min-height: 500px)';
const useMedia = (q: string): boolean => useSyncExternalStore((cb) => { const m = matchMedia(q); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); }, () => matchMedia(q).matches);
/** Room for two columns: a tablet, or a window on a computer. */
export const useWide = (): boolean => useMedia(WIDE);
/** Room for the menu at the side: a tablet held sideways, or a computer. */
export const useDesk = (): boolean => useMedia(DESK);
/** A mouse or a trackpad, so most likely a real keyboard too. */
export const useMouse = (): boolean => useMedia('(hover: hover) and (pointer: fine)');
