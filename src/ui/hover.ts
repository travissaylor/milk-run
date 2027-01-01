import type { App } from '../app.ts';
import { ENGINE } from '../sim/goods.ts';
import { LOOP } from '../sim/net.ts';
import { TIERS } from '../sim/places.ts';
import { miles, status, steepWord } from './advice.ts';
import { count, h, img, type Kid } from './dom.ts';

/** With a mouse, a small card beside the pointer says what it is over. It never takes a click. */
export class Hover {
  private el = h('div', { id: 'tip' }); private what = ''; private text = ''; private since = 0; private next = 0; private w = 0; private h = 0;
  constructor(private app: App) { document.body.append(this.el); }
  frame(t: number): void {
    const a = this.app, m = a.input.mouse, on = m.fine && m.over && a.playing && !a.mode && !a.sheets.modal && !a.input.busy;
    if (!on) { if (this.what) this.leave(); return; }
    if (t > this.next) { this.next = t + 100; const f = this.find(m.x, m.y); if (!f) { this.leave(); return; } if (f.id !== this.what) { this.what = f.id; this.since = t; a.input.el.style.cursor = 'pointer'; } this.say(f.says()); }
    if (!this.what) return; const x = m.x + 18 + this.w > innerWidth - 8 ? m.x - 14 - this.w : m.x + 18, y = Math.min(m.y + 18, innerHeight - this.h - 8);
    this.el.style.transform = `translate(${x}px,${y}px)`; this.el.classList.toggle('on', t - this.since > 160);
  }
  private leave(): void { this.what = this.text = ''; this.el.classList.remove('on'); this.app.input.el.style.cursor = ''; }
  private say(kids: Kid): void { const box = h('div', {}, kids); if (box.innerHTML === this.text) return; this.text = box.innerHTML; this.el.replaceChildren(box); this.w = this.el.offsetWidth; this.h = this.el.offsetHeight; }
  private find(x: number, y: number): { id: string; says: () => Kid } | null {
    const a = this.app, g = a.game, goods = (word: string, list: [string, number][]): Kid => list.length > 0 && h('div.goods', {}, h('span.soft', {}, word), list.slice(0, 5).map(([k, n]) => h('span', {}, img(a.booth.thing(k)), n >= 1 && count(n))));
    const t = g.trains.find((v) => v.id === a.trainAt(x, y, 16)); if (t) { const on = new Map<string, number>(); for (const b of t.load) on.set(b.g, (on.get(b.g) ?? 0) + b.n); return { id: `t${t.id}`, says: () => [h('b', {}, t.name || ENGINE[t.engine].name), h('div', {}, status(g, t)), goods('Carries', [...on]), h('div.soft', {}, g.lineOf(t)?.name)] }; }
    const sign = a.labels.hit(x, y), at = sign >= 0 ? { place: sign } : a.groundAt(x, y, 14); if (!at) return null;
    if ('place' in at) { const p = g.at(at.place), needs = g.needs(p)?.filter(([k, n]) => (p.got[k] ?? 0) < n).map(([k]): [string, number] => [k, 0]), stock = Object.entries(p.stock).filter(([, v]) => v.n >= 1).map(([k, v]): [string, number] => [k, v.n]); return { id: `p${p.id}`, says: () => [h('b', {}, g.specOf(p.id).name), h('div.soft', {}, g.net.station.has(p.id) ? TIERS[p.tier] : 'Not on your railway yet'), goods('Has', stock), goods(needs ? 'To grow' : 'Buys', needs ?? [...g.wants(p).keys()].map((k) => [k, 0]))] }; }
    const s = g.net.segs.get(at.seg)!; let steep = 0; for (let k = 0; k < s.kinds.length; k++) steep = Math.max(steep, Math.abs(s.hs[k + 1] - s.hs[k]) / (s.cum[k + 1] - s.cum[k]));
    return { id: `s${s.id}`, says: () => [h('b', {}, s.type === LOOP ? 'Passing place' : s.double ? 'Double track' : 'Single track'), h('div.soft', {}, `${miles(s.len)}, ${steepWord(steep).toLowerCase()}`), g.closed(s) && h('div.bad', {}, 'Closed. The water is over it.')] };
  }
}
