import type { App } from '../app.ts';
import { h, img, Part, type Kid } from './dom.ts';
import { icon } from './icons.ts';
import { MODALS, PANELS } from './panels.ts';

/** Which panel, and what it is about. Only names and numbers, never a piece of the game itself, so an open panel can outlive anything. */
export interface Ref { k: string; id?: number; i?: number; tab?: string; stage?: number; name?: string; [x: string]: unknown }
export interface Drawn { title: Kid; sub?: Kid; pic?: string; size?: 'mid' | 'tall'; tabs?: Kid; body: Kid; /** The main button, always in reach below the list. */ foot?: Kid }
/** `key` says when to draw again. When it is null, whatever the panel was about is gone and it closes. */
export interface Panel { key(a: App, r: Ref): string | null; draw(a: App, r: Ref): Drawn; open?(a: App, r: Ref): void; close?(a: App, r: Ref): void }

export class Sheets {
  private stack: Ref[] = []; el: HTMLElement | null = null; private part: Part | null = null; private key = ''; private down = false; private lifts = 0;
  modal: Ref | null = null; private modalEl: HTMLElement | null = null; private modalPart: Part | null = null; private modalKey = '';
  constructor(private app: App) { addEventListener('pointerdown', (e) => { this.lifts++; this.down = !!(e.target as Element)?.closest?.('#sheet, #modal'); }, { capture: true, passive: true }); /* On a phone the click follows a few frames after the finger leaves, and has to find the same button there. */ for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { const d = ++this.lifts; setTimeout(() => { if (d === this.lifts) this.down = false; }, 200); }, { capture: true, passive: true }); addEventListener('click', () => { this.down = false; }, { capture: true, passive: true }); }
  get top(): Ref | undefined { return this.stack[this.stack.length - 1]; }
  /** Shows a panel in place of whatever was open. With `push`, the back arrow returns to the one before. */
  open(r: Ref, push = false): void { if (this.app.mode) this.app.setMode(null); const was = this.top; if (was) PANELS[was.k].close?.(this.app, was); const same = was && was.k === r.k; this.stack = push && !same ? [...this.stack, r] : push ? [...this.stack.slice(0, -1), r] : [r]; PANELS[r.k].open?.(this.app, r); this.draw(!was); }
  push(r: Ref): void { this.app.sound.play('open'); this.open(r, true); }
  back(): void { const was = this.stack.pop(); if (was) PANELS[was.k].close?.(this.app, was); const now = this.top; if (now) PANELS[now.k].open?.(this.app, now); this.app.sound.play('close'); this.draw(false); }
  close(): void { const was = this.top; if (was) PANELS[was.k].close?.(this.app, was); this.stack = []; this.draw(false); }
  closeAll(): void { this.close(); this.dismiss(); }
  private draw(fresh: boolean): void {
    const r = this.top, a = this.app; if (!r) { if (this.el) { this.el.remove(); this.el = this.part = null; a.hud.chrome(); a.layout(); } return; }
    const key = PANELS[r.k].key(a, r); if (key === null) { this.stack.pop(); PANELS[r.k].close?.(a, r); this.draw(false); return; }
    const made = !this.el; if (!this.el) { this.el = h('section', { id: 'sheet', role: 'dialog' }); this.part = new Part(this.el); a.ui.append(this.el); } else if (fresh) this.el.style.animation = 'none';
    const id = `${r.k}:${r.id ?? ''}:${r.tab ?? ''}`, same = this.el.dataset.of === id, keep = same ? this.el.querySelector('.scroll')?.scrollTop ?? 0 : 0, sides = same ? [...this.el.querySelectorAll('.sideways')].map((s) => s.scrollLeft) : []; this.key = `${id}|${key}`; this.el.dataset.of = id; let size = '';
    this.part!.draw(() => { const d = PANELS[r.k].draw(a, r); size = d.size ?? ''; return [h('header', {}, this.stack.length > 1 && h('button.hb', { onclick: () => this.back(), 'aria-label': 'Back' }, icon('back')), d.pic && img(d.pic), h('div.grow', {}, h('h2', {}, d.title), d.sub && h('p', {}, d.sub)), h('button.hb', { onclick: () => { a.sound.play('close'); this.close(); }, 'aria-label': 'Close', id: 'shut' }, icon('x'))), d.tabs, h('div.scroll', {}, h('div.body', {}, d.body)), d.foot && h('div.foot', {}, d.foot)]; });
    this.el.classList.toggle('mid', size === 'mid'); this.el.classList.toggle('tall', size === 'tall'); const s = this.el.querySelector('.scroll'); if (s) s.scrollTop = keep; this.el.querySelectorAll('.sideways').forEach((v, i) => { if (sides[i]) v.scrollLeft = sides[i]; else v.querySelector('.on')?.scrollIntoView?.({ block: 'nearest', inline: 'center' }); }); this.swipe(this.el.querySelector('header')!); if (made) a.hud.chrome(); a.layout();
  }
  /** A pull downwards on the green bar puts the sheet away. */
  private swipe(bar: HTMLElement): void { let y0 = 0, on = false; bar.addEventListener('pointerdown', (e) => { if (this.app.wide || (e.target as Element).closest('button')) return; y0 = e.clientY; on = true; bar.setPointerCapture(e.pointerId); this.el!.style.animation = 'none'; }); bar.addEventListener('pointermove', (e) => { if (on && this.el) this.el.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; }); const end = (e: PointerEvent) => { if (!on) return; on = false; if (e.clientY - y0 > 60) { this.app.sound.play('close'); this.close(); } else if (this.el) this.el.style.transform = ''; }; bar.addEventListener('pointerup', end); bar.addEventListener('pointercancel', end); }
  redraw(): void { if (this.top) this.draw(false); }
  update(): void {
    const r = this.top; if (r && this.part) { const key = PANELS[r.k].key(this.app, r); if (key === null) this.draw(false); else if (`${r.k}:${r.id ?? ''}:${r.tab ?? ''}|${key}` !== this.key && !this.down) this.draw(false); else this.part.update(); }
    if (this.modal && this.modalPart) { const key = MODALS[this.modal.k].key(this.app, this.modal); if (key === null) this.dismiss(); else if (key !== this.modalKey && !this.down) this.drawModal(); else this.modalPart.update(); }
  }
  /** A card in the middle of the screen. The railway rests while one is up. */
  pop(r: Ref): void { this.dismiss(); this.app.input.drop(); this.modal = r; this.modalEl = h('div', { id: 'modal', onclick: (e: Event) => { if (e.target === this.modalEl) this.dismiss(); } }); this.modalPart = new Part(this.modalEl); this.app.ui.append(this.modalEl); document.body.classList.add('asking'); this.app.sound.play('open'); this.drawModal(); this.app.layout(); }
  private drawModal(): void { const r = this.modal!, m = MODALS[r.k]; const key = m.key(this.app, r); if (key === null) { this.dismiss(); return; } this.modalKey = key; this.modalPart!.draw(() => m.draw(this.app, r)); }
  dismiss(): void { const r = this.modal; if (!r) return; this.modal = null; this.modalEl?.remove(); document.body.classList.remove('asking'); this.modalEl = this.modalPart = null; this.app.layout(); MODALS[r.k].close?.(this.app, r); }
}
export interface Modal { key(a: App, r: Ref): string | null; draw(a: App, r: Ref): Kid; close?(a: App, r: Ref): void }
