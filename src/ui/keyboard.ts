// Keeps the field being typed in above the iPhone keyboard.
// In an installed iOS app, innerHeight shrinks together with the visual viewport when the keyboard
// opens, so the two can't be compared. The full height is remembered from before typing started.
const FIELDS = 'input:not([type=checkbox], [type=radio], [type=file], [type=date], [type=datetime-local]), textarea';
const BAR = 64; // the floating bar with the arrows and tick that iOS 26 puts above its keyboard
const root = document.documentElement;
const vv = window.visualViewport;
const touch = matchMedia('(pointer: coarse)').matches;

let full = window.innerHeight;
let width = window.innerWidth;
let shown = 0;
let last = 0; // height of this phone's keyboard, once seen
let timer = 0;

const field = (): HTMLElement | null => { const el = document.activeElement as HTMLElement | null; return el?.matches?.(FIELDS) ? el : null; };
const covered = (): number => (vv ? Math.round(full - vv.height - vv.offsetTop) : 0);

function apply(px: number) {
  if (px === shown) return;
  shown = px;
  root.style.setProperty('--kb', px ? `${px + BAR}px` : '0px');
}

function reveal(el: HTMLElement) {
  const row = (el.closest('label, [data-field]') ?? el).getBoundingClientRect();
  const top = (vv?.offsetTop ?? 0) + 72;
  const bottom = full - shown - BAR - 8;
  const by = row.bottom > bottom ? row.bottom - bottom : row.top < top ? row.top - top : 0;
  if (Math.abs(by) < 2) return;
  const box = el.closest('[data-scroll]');
  if (box) box.scrollBy({ top: by, behavior: 'smooth' });
  else if (!el.closest('dialog')) window.scrollBy({ top: by, behavior: 'smooth' });
}

function measure() {
  if (!vv || vv.scale > 1.02) return;
  const el = field();
  if (!el) {
    if (window.innerWidth !== width || window.innerHeight > full) { full = window.innerHeight; width = window.innerWidth; }
    return;
  }
  const px = covered();
  if (px > 120) { last = px; apply(px); reveal(el); }
}

export function keyboardGone() {
  clearTimeout(timer);
  apply(0);
  if (vv && vv.offsetTop > 0) window.scrollTo(window.scrollX, window.scrollY); // iOS 26.0 can leave the page shifted
  setTimeout(measure, 350);
}

if (touch && vv) {
  document.addEventListener('focusin', () => {
    const el = field();
    if (!el) return;
    clearTimeout(timer);
    // Move together with the keyboard instead of after it, then correct to the exact height.
    apply(last || Math.round(full * 0.4));
    requestAnimationFrame(() => reveal(el));
    timer = window.setTimeout(() => { if (field() && covered() < 120) apply(0); else measure(); }, 700);
  });
  document.addEventListener('focusout', () => { setTimeout(() => { if (!field()) keyboardGone(); }, 60); });
  vv.addEventListener('resize', measure);
  vv.addEventListener('scroll', measure);
}
