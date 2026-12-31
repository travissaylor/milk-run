import type { App } from './app.ts';

interface Finger { x: number; y: number; x0: number; y0: number; t: number; mouse: boolean }
const SLIP = 9;
/** Turns fingers, mouse and keys into looking around, picking and drawing. Only one of the three can happen at a time. */
export class Input {
  private f = new Map<number, Finger>(); private what: 'none' | 'maybe' | 'pan' | 'pinch' | 'mode' = 'none'; private vx = 0; private vy = 0; private lastT = 0; mouse = { x: 0, y: 0, over: false, fine: false };
  constructor(private el: HTMLElement, private app: App) {
    el.addEventListener('pointerdown', (e) => this.down(e)); el.addEventListener('pointermove', (e) => this.move(e)); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, (e) => this.up(e, n !== 'pointerup'));
    el.addEventListener('wheel', (e) => { e.preventDefault(); if (!app.view) return; const d = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY; app.stopFollow(); app.view.zoom(Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX, e.clientY); }, { passive: false });
    el.addEventListener('pointerleave', () => { this.mouse.over = false; });
    addEventListener('keydown', (e) => this.key(e));
    // The page itself must never move, zoom or select anything.
    const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); }; for (const n of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'selectstart', 'dragstart']) document.addEventListener(n, (e) => { if (!(e.target instanceof HTMLInputElement)) stop(e); }, { passive: false });
    document.addEventListener('touchmove', (e) => { const t = e.target as Element | null; if (e.touches.length > 1 || !t?.closest?.('.scroll, .sideways, input')) stop(e); }, { passive: false });
  }
  /** Forgets every finger, for when the page was hidden halfway through a drag. */
  drop(): void { if (this.what === 'mode') this.app.mode?.cancel?.(); this.f.clear(); this.what = 'none'; }
  get busy(): boolean { return this.what !== 'none'; }
  private down(e: PointerEvent): void {
    if (!this.app.playing || (e.pointerType === 'mouse' && e.button > 1)) return; this.mouse.fine = e.pointerType === 'mouse'; try { this.el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    if (this.f.size > 1) return; this.f.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), mouse: e.pointerType === 'mouse' });
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    if (this.f.size === 2) { if (this.what === 'mode') this.app.mode?.cancel?.(); this.what = 'pinch'; this.app.stopFollow(); return; }
    this.vx = this.vy = 0; this.app.view.look(this.app.view.at.x, this.app.view.at.y, this.app.view.at.d); this.what = e.button !== 1 && this.app.mode?.down?.(e.clientX, e.clientY, e.pointerType !== 'mouse') ? 'mode' : 'maybe';
  }
  private move(e: PointerEvent): void {
    this.mouse = { x: e.clientX, y: e.clientY, over: true, fine: e.pointerType === 'mouse' }; const p = this.f.get(e.pointerId); if (!p) return; const view = this.app.view, px = p.x, py = p.y;
    if (this.what === 'pinch') { const o = [...this.f].find(([id]) => id !== e.pointerId)?.[1]; p.x = e.clientX; p.y = e.clientY; if (!o) return; const d0 = Math.hypot(px - o.x, py - o.y), d1 = Math.hypot(p.x - o.x, p.y - o.y), mx = (p.x + o.x) / 2, my = (p.y + o.y) / 2; view.drag((px + o.x) / 2, (py + o.y) / 2, mx, my); if (d0 > 12) view.zoom(d1 / d0, mx, my); return; }
    p.x = e.clientX; p.y = e.clientY; if (this.what === 'mode') { this.app.mode?.move?.(p.x, p.y); return; }
    if (this.what === 'maybe' && Math.hypot(p.x - p.x0, p.y - p.y0) > SLIP) { this.what = 'pan'; this.app.stopFollow(); view.drag(p.x0, p.y0, p.x, p.y); this.lastT = e.timeStamp; return; }
    if (this.what === 'pan') { view.drag(px, py, p.x, p.y); const dt = Math.max(1, e.timeStamp - this.lastT); this.lastT = e.timeStamp; const k = Math.min(1, dt / 40); this.vx += ((p.x - px) / dt - this.vx) * k; this.vy += ((p.y - py) / dt - this.vy) * k; }
  }
  private up(e: PointerEvent, lost: boolean): void {
    const p = this.f.get(e.pointerId); if (!p) return; this.f.delete(e.pointerId); const what = this.what;
    if (what === 'pinch') { if (this.f.size) { const o = [...this.f.values()][0]; o.x0 = o.x; o.y0 = o.y; this.what = 'pan'; this.vx = this.vy = 0; } else this.what = 'none'; return; } this.what = 'none';
    if (what === 'mode') { if (lost) this.app.mode?.cancel?.(); else this.app.mode?.up?.(p.x, p.y); return; }
    if (what === 'maybe' && !lost && performance.now() - p.t < 700) { if (!this.app.mode?.tap?.(p.x, p.y, !p.mouse)) this.app.tap(p.x, p.y, !p.mouse); return; }
    if (what === 'pan' && !lost && e.timeStamp - this.lastT < 70) { const c = this.app.view.cell, s = Math.hypot(this.vx, this.vy); if (s > 0.25) this.app.view.glide((-this.vx * 190) / c, (-this.vy * 190) / c / 0.7); }
  }
  private key(e: KeyboardEvent): void {
    const a = this.app; if (!a.playing || e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement) return; const k = e.key, step = a.view.at.d * 0.22;
    const go = (fn: () => void) => { fn(); e.preventDefault(); };
    if (k === 'Escape') return go(() => a.escape()); if (a.sheets.modal) return;
    if (k === ' ') { if (document.activeElement instanceof HTMLButtonElement && document.activeElement !== document.body) document.activeElement.blur(); return go(() => a.togglePause()); }
    if (k === '1' || k === '2' || k === '3') return go(() => a.setSpeed(+k)); const low = k.toLowerCase();
    if (low === 't') return go(() => a.openTrack()); if (low === 'l') return go(() => a.toggle('lines')); if (low === 'j') return go(() => a.toggle('jobs')); if (low === 'o') return go(() => a.toggle('overview')); if (low === 'b') return go(() => a.toggle('book')); if (low === 'z') return go(() => a.undo());
    if (k === '+' || k === '=') return go(() => a.view.zoom(1.25, a.view.w / 2, a.view.h / 2)); if (k === '-') return go(() => a.view.zoom(0.8, a.view.w / 2, a.view.h / 2)); if (k === 'Enter' && a.mode?.enter && !(document.activeElement instanceof HTMLButtonElement)) return go(() => a.mode!.enter!());
    if (k.startsWith('Arrow')) go(() => { a.stopFollow(); a.view.glide(k === 'ArrowLeft' ? -step : k === 'ArrowRight' ? step : 0, k === 'ArrowUp' ? -step : k === 'ArrowDown' ? step : 0); });
  }
}
