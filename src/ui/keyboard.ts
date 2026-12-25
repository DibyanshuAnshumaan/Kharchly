// The iPhone doesn't reliably tell an installed web app that its keyboard is open, or how tall it is.
// So the app is laid out so that text fields sit in the top part of the screen, clear of any keyboard.
// This file covers the leftovers, such as a sheet scrolled down or very large text: while a field is
// being typed in, assume the tallest keyboard with its toolbar, and scroll the field above that line.
const FIELDS = 'textarea, input:not([type=checkbox], [type=radio], [type=file], [type=date], [type=datetime-local])';
const root = document.documentElement;
export const keyboardHeight = (): number => Math.max(350, Math.round(window.screen.height * 0.46));

let full = window.innerHeight;
const field = (): HTMLElement | null => { const el = document.activeElement as HTMLElement | null; return el?.matches?.(FIELDS) ? el : null; };

function reveal() {
  const el = field();
  const box = el?.closest('[data-scroll]');
  if (!el || !box) return;
  const row = (el.closest('label') ?? el).getBoundingClientRect();
  const limit = full - keyboardHeight() - 8;
  if (row.bottom > limit) box.scrollTop += row.bottom - limit;
}

if (matchMedia('(pointer: coarse)').matches) {
  document.addEventListener('focusin', () => {
    if (!field()) return;
    root.style.setProperty('--kb', `${keyboardHeight()}px`);
    for (const wait of [0, 150, 400, 800]) setTimeout(reveal, wait); // the phone may scroll by itself in between
  });
  document.addEventListener('focusout', () => { setTimeout(() => { if (!field()) root.style.setProperty('--kb', '0px'); }, 60); });
  window.addEventListener('resize', () => { if (!field()) full = window.innerHeight; });
}
