/** Work for moments when nothing else happens. Each piece may name the next one. Gives a way to stop. */
export type Piece = () => Piece | null;
export function idle(piece: Piece, wait = 600): () => void {
  let stopped = false, next: Piece | null = piece;
  // Safari has no requestIdleCallback: there it's a short pause between small pieces.
  const ask = (window as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => void }).requestIdleCallback ?? ((f: () => void) => { setTimeout(f, 60); });
  const run = () => { if (stopped || !next) return; next = next(); if (next) ask(run, { timeout: 2000 }); };
  setTimeout(() => { if (!stopped) ask(run, { timeout: 4000 }); }, wait);
  return () => { stopped = true; };
}
