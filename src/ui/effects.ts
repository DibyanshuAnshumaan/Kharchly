// "Automatic" effects: watches how smoothly the first movements run, and turns the glass off on a phone that can't keep up.
import { stuttered } from '../lib/smooth.ts';
import { getState } from '../lib/store.ts';
import { lightEffects } from './look.ts';
import { toast } from './Toast.tsx';

const KEY = 'kharchly-slow';
const LOOKS = 8, STRIKES = 3; // three stuttering movements out of the first eight
const middle = (a: number[]): number => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
const record = (ms: number): Promise<number[]> => new Promise((done) => {
  const frames: number[] = []; let last = 0; const from = performance.now();
  const tick = (now: number) => { if (last) frames.push(now - last); last = now; if (performance.now() - from < ms) requestAnimationFrame(tick); else done(frames); };
  requestAnimationFrame(tick);
});

export async function watchEffects(): Promise<void> {
  try { // a new version may run better: judge again
    if (localStorage.getItem(KEY) !== null && localStorage.getItem(KEY) !== __VERSION__) { localStorage.removeItem(KEY); dispatchEvent(new Event('kharchly-look')); }
  } catch { return; }
  if (lightEffects()) return;
  let calm = 0, looks = 0, strikes = 0, busy = false;
  const on = async () => {
    if (busy || !calm || looks >= LOOKS) return;
    if (lightEffects() || getState().data.settings.phone.effects !== 'auto') return;
    busy = true;
    const frames = await record(420);
    busy = false; looks++;
    if (stuttered(frames, calm)) strikes++;
    if (strikes >= STRIKES) {
      looks = LOOKS;
      try { localStorage.setItem(KEY, __VERSION__); } catch { return; }
      dispatchEvent(new Event('kharchly-look'));
      toast('Effects are now lighter, to keep Kharchly quick. You can change this under Personalise.');
    }
    if (looks >= LOOKS) document.removeEventListener('click', on, true);
  };
  document.addEventListener('click', on, true);
  setTimeout(() => void record(300).then((f) => { calm = Math.max(7, middle(f)); }), 1800); // how fast this screen runs at rest
}
