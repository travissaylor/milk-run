/** A few helpers for building the interface by hand. Anything given as a function is kept up to date while it is on the screen. */
export type Kid = Node | string | number | false | null | undefined | (() => string | number) | Kid[];
type Props = Record<string, unknown>;
let scope: (() => void)[] | null = null;
/** Runs now, and again on every update of the part being drawn. */
export function live(fn: () => void): void { fn(); scope?.push(fn); }

function add(el: Element, kid: Kid): void {
  if (kid === null || kid === undefined || kid === false) return;
  if (Array.isArray(kid)) { for (const k of kid) add(el, k); return; }
  if (typeof kid === 'function') { const t = document.createTextNode(''); let last = ''; el.append(t); live(() => { const v = String(kid()); if (v !== last) t.data = last = v; }); return; }
  el.append(kid instanceof Node ? kid : String(kid));
}
/** h('button.big', { onclick }, 'Text'). Names of properties that start with "on" are listeners. */
export function h<K extends HTMLElement = HTMLElement>(spec: string, props: Props = {}, ...kids: Kid[]): K {
  const [tag, ...cls] = spec.split('.'), el = document.createElement(tag || 'div'); if (cls.length) el.className = cls.join(' '); if (tag === 'button') (el as HTMLButtonElement).type = 'button';
  for (const k in props) {
    const v = props[k]; if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else if (typeof v === 'function') { let last: unknown = null; live(() => { const n = (v as () => unknown)(); if (n === last) return; last = n; set(el, k, n); }); }
    else set(el, k, v);
  }
  add(el, kids); return el as K;
}
function set(el: HTMLElement, k: string, v: unknown): void {
  if (k === 'class') { for (const c of (el.dataset.live ?? '').split(' ').filter(Boolean)) el.classList.remove(c); const s = String(v || ''); el.dataset.live = s; for (const c of s.split(' ').filter(Boolean)) el.classList.add(c); }
  else if (k === 'style') el.style.cssText = String(v); else if (k === 'html') el.innerHTML = String(v);
  else if (k in el && k !== 'list') (el as unknown as Record<string, unknown>)[k] = v; else if (v === false || v === null || v === undefined) el.removeAttribute(k); else el.setAttribute(k, String(v));
}
/** A part of the page that can be drawn again and kept up to date. */
export class Part {
  private fns: (() => void)[] = [];
  constructor(public el: HTMLElement) {}
  draw(make: () => Kid): void { const old = scope; scope = this.fns = []; const box = document.createDocumentFragment(); add(box as unknown as Element, make()); this.el.replaceChildren(box); scope = old; }
  update(): void { for (const f of this.fns) f(); }
}
export const img = (src: string, cls = '', alt = ''): HTMLImageElement => { const i = new Image(); i.src = src; i.className = cls; i.alt = alt; i.draggable = false; return i; };
/** A bar that fills from 0 to 1. */
export const bar = (of: () => number, cls = ''): HTMLElement => h(`div.bar${cls ? `.${cls}` : ''}`, { role: 'presentation' }, h('i', { style: () => `transform:scaleX(${Math.max(0, Math.min(1, of())).toFixed(3)})` }));
export const money = (n: number): string => { const v = Math.round(Math.abs(n)); return `${n < 0 && v ? '−' : ''}$${v >= 1e7 ? `${(v / 1e6).toFixed(1)}M` : v.toLocaleString('en-US')}`; };
export const count = (n: number): string => Math.floor(n + 1e-6).toLocaleString('en-US');
export const clock = (s: number): string => { const v = Math.max(0, Math.ceil(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
