// What a computer adds: rows of chips that turn with the wheel, because a mouse can't push them sideways.
const seen = new WeakSet<Element>();
export function watchMouse(): void {
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const row = (e.target as Element | null)?.closest?.('.no-bar');
    if (!row || seen.has(row)) return;
    seen.add(row);
    row.addEventListener('wheel', (w) => {
      const { deltaX, deltaY } = w as WheelEvent, most = row.scrollWidth - row.clientWidth;
      if (most <= 0 || Math.abs(deltaX) >= Math.abs(deltaY)) return;
      if ((deltaY < 0 && row.scrollLeft <= 0) || (deltaY > 0 && row.scrollLeft >= most - 1)) return; // at its end the page moves on
      w.preventDefault(); row.scrollLeft += deltaY;
    }, { passive: false });
  }, { passive: true });
}
