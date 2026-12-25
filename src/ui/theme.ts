import type { Theme } from '../lib/types.ts';

/** Remembers the choice where theme.js can read it before the app starts, and applies it now. */
export function useThisTheme(theme: Theme) {
  try { if (localStorage.getItem('kharchly-theme') === theme) return; localStorage.setItem('kharchly-theme', theme); } catch { return; }
  dispatchEvent(new Event('kharchly-theme'));
}
