import { useSyncExternalStore } from 'react';
import type { Settings } from '../lib/types.ts';

const KEYS = ['theme', 'accent', 'text', 'effects'] as const;
/** Remembers the look where theme.js can read it before the app starts, and applies it now. */
export function useThisLook({ theme, accent, phone }: Pick<Settings, 'theme' | 'accent' | 'phone'>) {
  const now = { theme, accent, text: phone.text, effects: phone.effects };
  let changed = false;
  try { for (const k of KEYS) if (localStorage.getItem(`kharchly-${k}`) !== now[k]) { localStorage.setItem(`kharchly-${k}`, now[k]); changed = true; } } catch { return; }
  if (changed) dispatchEvent(new Event('kharchly-look'));
}
export const lightEffects = (): boolean => document.documentElement.dataset.effects === 'light';
/** Follows the look as it changes, whoever changed it. */
export const useLightEffects = (): boolean => useSyncExternalStore((cb) => { addEventListener('kharchly-look', cb); return () => removeEventListener('kharchly-look', cb); }, lightEffects);
