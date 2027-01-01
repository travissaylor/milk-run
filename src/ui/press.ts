/**
 * On an iPhone held sideways, iOS takes a tap near the top of the page and never sends the click (seen in iOS 26, in Safari and from the home screen).
 * When a short, still touch ends on the button where it began and no click follows, this presses the button. A click that turns up after all is
 * dropped, so nothing is ever pressed twice.
 */
export function press(): void {
  let from: { el: HTMLElement; x: number; y: number; t: number; id: number } | null = null, timer = 0, sent = -1e9, slid = -1e9;
  const on = (n: string, f: (e: PointerEvent) => void) => addEventListener(n, f as EventListener, { capture: true, passive: true });
  on('scroll', () => { slid = performance.now(); from = null; });
  on('pointerdown', (e) => {
    const el = (e.target as Element | null)?.closest?.<HTMLElement>('button, input[type=text]'), t = performance.now(); if (e.pointerType !== 'touch') sent = -1e9;
    // A finger that stops a moving list is not pressing anything.
    from = e.pointerType === 'touch' && e.isPrimary && el && t - slid > 120 ? { el, x: e.clientX, y: e.clientY, t, id: e.pointerId } : null;
  });
  on('pointercancel', () => { from = null; });
  on('pointerup', (e) => {
    const f = from; from = null; sent = -1e9; if (!f || e.pointerId !== f.id || performance.now() - f.t > 600 || Math.hypot(e.clientX - f.x, e.clientY - f.y) > 10) return;
    clearTimeout(timer); timer = window.setTimeout(() => { const card = document.getElementById('modal'); if (!f.el.isConnected || (card && !card.contains(f.el))) return; sent = performance.now(); if (f.el instanceof HTMLInputElement) f.el.focus({ preventScroll: true }); f.el.click(); }, 90);
  });
  addEventListener('click', (e) => { if (!e.isTrusted) return; clearTimeout(timer); if (performance.now() - sent < 1000) { e.stopImmediatePropagation(); e.preventDefault(); } sent = -1e9; }, { capture: true });
}
