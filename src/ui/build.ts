import { Color } from 'three';
import type { App, Mode } from '../app.ts';
import type { Poly } from '../render/curve.ts';
import { LINE_COLORS, type Game, type Line } from '../sim/game.ts';
import { LINE, STATION_HALF } from '../sim/net.ts';
import type { End, Plan, PlanFail, Style } from '../sim/plan.ts';
import { taskNow } from '../sim/journey.ts';
import { engines, miles, steepWord, suggest } from './advice.ts';
import { clock, h, money, Part, type Kid } from './dom.ts';
import { icon } from './icons.ts';
import { pay } from './panels.ts';

/** How far above the finger the pen draws, so the finger does not hide it. */
const LIFT = 54, EDGE = 46;
const FAILS: Record<PlanFail, string> = { far: 'That is too far in one go. Stop somewhere on the way.', closed: 'That land is still under its dust sheet.', water: 'There is no way across the water here.', steep: 'Too steep. Go around the hill.', blocked: 'No room to get through. Try starting from track nearby.', short: 'That is too close to need track.' };
const SHORT: Record<PlanFail, string> = { far: 'Too far', closed: 'Under the sheet', water: 'Deep water', steep: 'Too steep', blocked: 'In the way', short: '' };
const green = new Color('#3fae5a'), amber = new Color('#eeb021'), red = new Color('#d8342a'), grey = new Color('#d9cfb8'), mix = new Color();
export const steepColor = (v: number): Color => (v < 0.13 ? mix.copy(green).lerp(amber, Math.max(0, (v - 0.04) / 0.09)) : mix.copy(amber).lerp(red, Math.min(1, (v - 0.13) / 0.13))).clone();
const same = (a: End, b: End): boolean => ('place' in a && 'place' in b ? a.place === b.place : 'seg' in a && 'seg' in b ? a.seg === b.seg && a.i === b.i : false);
/** A plan as a line to draw. New stations are shown at their full length, so it is plain where the platforms will lie. */
export function planPoly(p: Plan, g: Game): Poly {
  const pts: number[] = [], n = p.kinds.length; const put = (x: number, y: number, z: number) => pts.push(x, y, z);
  const yard = (e: End, x: number, y: number, z: number, out: boolean): number[][] => { if (!('place' in e) || g.net.station.has(e.place)) return []; const s = g.spot(e.place), dx = (s.x - x) / STATION_HALF, dy = (s.y - y) / STATION_HALF, r: number[][] = []; for (let i = 1; i <= STATION_HALF * 2; i++) r.push([x + dx * i, y + dy * i, z]); return out ? r : r.reverse(); };
  for (const q of yard(p.from, p.pts[0], p.pts[1], p.hs[0], false)) { put(q[0], q[1], q[2]); } for (let i = 0; i <= n; i++) put(p.pts[i * 2], p.pts[i * 2 + 1], p.hs[i]); for (const q of yard(p.to, p.pts[n * 2], p.pts[n * 2 + 1], p.hs[n], true)) put(q[0], q[1], q[2]);
  const c: Poly = { p: pts, cum: [0] }; for (let i = 3; i < pts.length; i += 3) c.cum.push(c.cum[c.cum.length - 1] + Math.hypot(pts[i] - pts[i - 3], pts[i + 1] - pts[i - 2])); return c;
}
/** Steepness along a plan, evened out a little so the colors run into each other. */
function slopes(c: Poly): (d: number) => Color { const n = c.cum.length - 1, v: number[] = []; for (let i = 0; i < n; i++) v.push(Math.abs(c.p[i * 3 + 5] - c.p[i * 3 + 2]) / (c.cum[i + 1] - c.cum[i])); return (d) => { let i = 0; while (i < n - 1 && c.cum[i + 1] < d) i++; const t = (d - c.cum[i]) / (c.cum[i + 1] - c.cum[i]), o = v[Math.max(0, Math.min(n - 1, t < 0.5 ? i - 1 : i + 1))]; return steepColor(v[i] + (o - v[i]) * Math.abs(t - 0.5)); }; }
/** About how long the best engine takes with a few wagons on. */
function runTime(a: App, p: Plan): number { const e = engines(a.game).filter((q) => q.id !== 'mossy').sort((x, y) => y.top - x.top)[0], c = e.climb * 0.8; let t = 6; for (let i = 0; i < p.kinds.length; i++) { const l = Math.hypot(p.pts[i * 2 + 2] - p.pts[i * 2], p.pts[i * 2 + 3] - p.pts[i * 2 + 1]), up = Math.abs(p.hs[i + 1] - p.hs[i]) / l; t += (l / (e.top * 0.85)) * (1 + up * c * 0.55); } return t; }

type Phase = 'pick' | 'draw' | 'hold' | 'card' | 'done';
/** Laying track: drag from a village or a piece of track to another. Nothing is spent until Build is pressed. */
export class TrackMode implements Mode {
  id = 'track'; el = h('section', { id: 'mode', role: 'dialog', 'aria-label': 'Lay track' }); private part = new Part(this.el); private pen = h('div', { id: 'pen' }, h('i'), h('b')); private bubble = this.pen.querySelector('b')!;
  phase: Phase = 'pick'; private from: End | null = null; private to: End | null = null; private path: number[] = []; private tip = { x: 0, y: 0 }; private finger = { x: 0, y: 0, x0: 0, y0: 0, touch: false, moved: false }; private plans: Partial<Record<Style, Plan | PlanFail>> = {}; private style: Style = 'mine'; private drawn = false;
  private planAt = 0; private planCost = 0; private stale = false; private built: { from: End; to: End; places: number[] } | null = null; private key = ''; private say = '';
  constructor(private app: App, start?: number) { if (start !== undefined && taskNow(app.game)?.id !== 'track') { this.from = { place: start }; } app.ui.append(this.pen); this.pen.style.display = 'none'; this.show(); }
  end(): void { this.app.view.overlay.showPlan(null); this.app.view.overlay.showRings([]); this.pen.remove(); }

  // ---- Finding ends ----

  private at(e: End): { x: number; y: number; h: number } { const g = this.app.game; if ('place' in e) return g.spot(e.place); if ('x' in e) return { x: e.x, y: e.y, h: g.land.smoothH(e.x, e.y) }; const s = g.net.segs.get(e.seg); return s ? { x: s.pts[e.i * 2], y: s.pts[e.i * 2 + 1], h: s.hs[e.i] } : { x: 0, y: 0, h: 0 }; }
  private alive(e: End): boolean { return 'place' in e ? this.app.game.isOpen(e.place) : 'seg' in e ? !!this.app.game.net.segs.get(e.seg) : true; }
  /** The village or piece of track at a point, if there is one close enough to mean it. */
  private snap(x: number, y: number, loose: number): End | null {
    const { game: g, view: v } = this.app; let best: End | null = null, bd = Math.max(1.75, (loose + 8) / v.cell);
    for (const p of g.s.places) { const s = g.specOf(p.id), d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = { place: p.id }; } } if (best) return best;
    bd = Math.max(0.6, (loose * 0.8) / v.cell); for (const s of g.net.segs.values()) { if (s.type !== LINE) continue; for (let i = 0; i <= s.kinds.length; i++) { const d = Math.hypot(s.pts[i * 2] - x, s.pts[i * 2 + 1] - y); if (d < bd && g.net.joinFits(s, i)) { bd = d; best = { seg: s.id, i }; } } } return best;
  }
  private snapPx(px: number, py: number, touch: boolean): End | null { const sign = this.app.labels.hit(px, py); if (sign >= 0) return { place: sign }; const p = this.app.view.pick(px, py); return this.snap(p.x, p.y, touch ? 30 : 16); }

  // ---- The finger ----

  down(px: number, py: number, touch: boolean): boolean {
    this.finger = { x: px, y: py, x0: px, y0: py, touch, moved: false }; if (this.phase === 'done') this.reset();
    if (this.phase === 'hold') { const q = this.app.view.project(this.tip.x, this.tip.y, this.at(this.tip).h); if (Math.hypot(q.x - px, q.y - py) < (touch ? 46 : 26) || (touch && Math.hypot(q.x - px, q.y + LIFT - py) < 40)) { this.start(); return true; } return false; }
    const e = this.snapPx(px, py, touch); if (!e) return false; this.grab = e; return true;
  }
  private grab: End | null = null;
  private start(): void { this.phase = 'draw'; this.app.stopFollow(); this.pen.style.display = ''; }
  move(px: number, py: number): void {
    const f = this.finger; f.x = px; f.y = py; if (!f.moved && Math.hypot(px - f.x0, py - f.y0) < 9) return;
    if (!f.moved) { f.moved = true; if (this.phase !== 'draw') { if (!this.grab) return; this.from = this.grab; this.to = null; this.plans = {}; const a = this.at(this.from); this.path = [a.x, a.y]; this.tip = { x: a.x, y: a.y }; this.drawn = true; this.start(); this.app.sound.play('snap', 0.7); this.show(); } }
    this.draw();
  }
  private draw(): void {
    const f = this.finger, v = this.app.view, far = Math.hypot(f.x - f.x0, f.y - f.y0), up = f.touch ? Math.min(LIFT, far * 0.8) : 0, p = v.pick(f.x, f.y - up), was = this.to;
    let e = this.snap(p.x, p.y, f.touch ? 26 : 16); if (!e && up > 20) { const q = v.pick(f.x, f.y); const n = this.snap(q.x, q.y, 14); if (n && 'place' in n) e = n; } if (e && this.from && same(e, this.from)) e = null;
    this.to = e; if (e && !(was && same(was, e))) this.app.sound.play('snap'); this.tip = { x: p.x, y: p.y };
    // Going back over the line takes it back.
    const P = this.path, near = Math.max(0.7, 14 / v.cell); let walked = 0; for (let i = P.length - 4; i >= 0; i -= 2) { walked += Math.hypot(P[i + 2] - P[i], P[i + 3] - P[i + 1]); if (walked > near * 3 && Math.hypot(P[i] - p.x, P[i + 1] - p.y) < near) { P.length = i + 2; break; } }
    if (Math.hypot(p.x - P[P.length - 2], p.y - P[P.length - 1]) > 0.5) P.push(p.x, p.y); this.stale = true; this.preview();
  }
  up(px: number, py: number): void {
    const f = this.finger; if (!f.moved) { const g = this.grab; this.grab = null; if (this.phase === 'draw') { this.phase = 'hold'; this.show(); return; } if (g) this.pick(g); return; }
    this.grab = null; if (this.phase !== 'draw') return; f.x = px; f.y = py; this.draw(); this.pen.style.display = 'none'; if (this.to) { this.finish(); return; }
    const a = this.at(this.from!); if (this.path.length < 4 || Math.hypot(this.tip.x - a.x, this.tip.y - a.y) < 1.6) { this.reset(); return; } this.hold();
  }
  /** Leaves a pin where the finger let go, to carry on from. */
  private hold(): void { this.phase = 'hold'; this.stale = true; this.preview(true); this.app.sound.play('tick'); this.show(); }
  cancel(): void { this.grab = null; if (this.phase === 'draw') { this.pen.style.display = 'none'; if (this.path.length > 4) this.hold(); else this.reset(); } }
  tap(px: number, py: number, touch: boolean): boolean {
    if (this.phase === 'done') { this.reset(); } const e = this.snapPx(px, py, touch); if (e) { this.pick(e); return true; }
    if (this.from && (this.phase === 'pick' || this.phase === 'hold')) { const p = this.app.view.pick(px, py); if (!this.path.length) { const a = this.at(this.from); this.path = [a.x, a.y]; } this.path.push(p.x, p.y); this.tip = p; this.drawn = true; this.hold(); } else if (this.phase === 'pick') { this.app.sound.play('no'); this.say = 'Start at a village or on a piece of track.'; this.show(); } return true;
  }
  /** Tapping one end and then the other works as well as dragging. */
  private pick(e: End): void {
    if (this.phase === 'card' || !this.from) { this.reset(); this.from = e; this.app.sound.play('snap'); this.show(); return; } if (same(e, this.from)) { this.reset(); this.app.sound.play('tick'); return; }
    if (!this.path.length) { const a = this.at(this.from); this.path = [a.x, a.y]; this.drawn = false; } this.to = e; this.app.sound.play('snap'); this.finish();
  }
  enter(): void { if (this.phase === 'card') this.lay(); }
  private reset(): void { this.phase = 'pick'; this.from = this.to = null; this.path = []; this.plans = {}; this.say = ''; this.pen.style.display = 'none'; this.app.view.overlay.showPlan(null); this.show(); }

  // ---- Plans ----

  /** Works out the track while the finger is moving, as often as the phone can manage. */
  private preview(now = false): void {
    const t = performance.now(); if (!this.stale || (!now && t < this.planAt)) return; this.stale = false; const v = this.app.view, g = this.app.game, end: End = this.to ?? { x: Math.round(this.tip.x), y: Math.round(this.tip.y) };
    const p = this.from && this.alive(this.from) ? g.plan(this.from, end, 'mine', [...this.path, this.tip.x, this.tip.y]) : 'blocked'; this.planCost = performance.now() - t; this.planAt = performance.now() + Math.min(400, 45 + this.planCost * 2.2);
    if (typeof p === 'string') { const a = this.path.concat(this.tip.x, this.tip.y), c: Poly = { p: [], cum: [0] }; for (let i = 0; i < a.length; i += 2) { const n = c.p.length; if (n && Math.hypot(a[i] - c.p[n - 3], a[i + 1] - c.p[n - 2]) < 0.05) continue; c.p.push(a[i], a[i + 1], Math.max(0, v.ground.height(a[i], a[i + 1]))); if (n) c.cum.push(c.cum[c.cum.length - 1] + Math.hypot(a[i] - c.p[n - 3], a[i + 1] - c.p[n - 2])); } v.overlay.showPlan(c.cum.length > 1 ? [{ poly: c, color: () => grey, width: 0.26, lift: 0.18 }] : null); }
    else { const c = planPoly(p, g); v.overlay.showPlan([{ poly: c, color: slopes(c), width: 0.4, lift: 0.16 }]); }
    this.bubble.textContent = typeof p === 'string' ? SHORT[p] : money(p.cost); this.pen.classList.toggle('ok', !!this.to && typeof p !== 'string');
  }
  private finish(): void {
    const g = this.app.game, way = this.drawn || this.path.length > 2 ? this.path : [], from = this.from!, to = this.to!; this.plans = { mine: g.plan(from, to, 'mine', way), gentle: g.plan(from, to, 'gentle'), cheap: g.plan(from, to, 'cheap') }; const ok = (['mine', 'gentle', 'cheap'] as Style[]).filter((s) => typeof this.plans[s] === 'object');
    this.pen.style.display = 'none'; if (!ok.length) { const why = this.plans.mine as PlanFail; this.app.sound.play('no'); this.reset(); this.say = FAILS[why]; this.show(); return; } if (!ok.includes(this.style)) this.style = ok[0]; else if (this.drawn && ok.includes('mine')) this.style = 'mine';
    this.phase = 'card'; this.show(); this.paint(); this.frameIt();
  }
  private paint(): void { const p = this.plans[this.style]; if (!p || typeof p === 'string') return; const c = planPoly(p, this.app.game); this.app.view.overlay.showPlan([{ poly: c, color: slopes(c), width: 0.4, lift: 0.16 }]); }
  /** Moves back far enough to see the whole plan above the card. */
  private frameIt(): void { const p = this.plans[this.style]; if (!p || typeof p === 'string') return; const v = this.app.view; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const c = planPoly(p, this.app.game).p; for (let i = 0; i < c.length; i += 3) { x0 = Math.min(x0, c[i]); x1 = Math.max(x1, c[i]); y0 = Math.min(y0, c[i + 1]); y1 = Math.max(y1, c[i + 1]); } const need = Math.max(x1 - x0 + 2.4, (y1 - y0) * 0.72 + 4); if (need > v.at.d || x0 < v.box.x0 || x1 > v.box.x1 || y0 < v.box.y0 || y1 > v.box.y1) v.look((x0 + x1) / 2, (y0 + y1) / 2 + 0.4, Math.max(v.at.d, need)); else v.look((x0 + x1) / 2, (y0 + y1) / 2 + 0.4, v.at.d); }
  private lay(): void {
    const p = this.plans[this.style], a = this.app, g = a.game; if (!p || typeof p === 'string') return; if (g.s.cash < p.cost) { a.sound.play('no'); return; } const ends = [p.from, p.to], places = ends.filter((e): e is { place: number } => 'place' in e).map((e) => e.place);
    if (g.buildTrack(p)) { a.sound.play('no'); return; } a.sound.play('build'); this.built = { from: p.from, to: p.to, places }; this.phase = 'done'; a.view.overlay.showPlan(null); this.show();
  }
  /** Goes on to a line that uses the new track, with its stops filled in as far as they are known. */
  private train(): void {
    const a = this.app, g = a.game, b = this.built!, stops = [...b.places]; if (stops.length === 1) { const near = g.s.places.filter((p) => g.linked(stops[0], p.id)).sort((x, y) => g.far(stops[0], x.id) - g.far(stops[0], y.id))[0]; if (near) stops.push(near.id); }
    if (stops.length === 2 && b.places.length === 2) { const had = g.s.lines.find((l) => l.stops.length === 2 && l.stops.includes(stops[0]) && l.stops.includes(stops[1])), l = had ?? g.addLine(stops)!; a.setMode(null); a.sheets.open({ k: 'builder', id: l.id, ...suggest(g, l.stops) }); return; } a.setMode(new LineMode(a, null, stops));
  }

  // ---- The card ----

  net(): void { if ((this.from && !this.alive(this.from)) || (this.to && !this.alive(this.to))) this.reset(); }
  frame(dt: number): void {
    if (this.phase === 'draw' && this.finger.moved) {
      const f = this.finger, v = this.app.view, i = v.inset, x = (f.x < i.left + EDGE ? -1 : f.x > v.w - i.right - EDGE ? 1 : 0), top = i.top + EDGE + (f.touch ? LIFT * 0.6 : 0), y = f.y < top ? -1 : f.y > v.h - Math.max(i.bottom, 60) - EDGE * 0.4 ? 1 : 0;
      if (x || y) { const s = v.at.d * 0.75 * dt; v.nudge(x * s, y * s); this.draw(); } else this.preview();
      const q = this.to ? v.project(this.at(this.to).x, this.at(this.to).y, this.at(this.to).h + 0.1) : { x: f.x, y: f.y - (f.touch ? Math.min(LIFT, Math.hypot(f.x - f.x0, f.y - f.y0) * 0.8) : 0) }; this.pen.style.transform = `translate(${q.x}px,${q.y}px)`;
    } else if (this.phase === 'hold') { this.pen.style.display = ''; const q = this.app.view.project(this.tip.x, this.tip.y, this.at(this.tip).h + 0.1); this.pen.style.transform = `translate(${q.x}px,${q.y}px)`; }
  }
  update(): void { this.part.update(); }
  private rings(): void { const g = this.app.game, o = this.app.view.overlay; if (this.phase === 'done' || this.phase === 'card') { o.showRings([]); return; } const f = this.from; if (f && 'seg' in f) { const a = this.at(f); o.showRings([{ x: a.x, y: a.y, r: 0.7 }, ...g.s.places.map((p) => ({ ...g.spot(p.id), r: 1.9 }))]); return; } o.showRings(g.s.places.map((p) => ({ ...g.spot(p.id), r: f && 'place' in f && f.place === p.id ? 1.3 : 1.9 }))); }
  private show(): void {
    const a = this.app, g = a.game, key = `${this.phase}|${this.style}|${this.say}|${!!this.from}`; this.rings(); if (key === this.key && this.phase !== 'card') return; this.key = key;
    const name = (e: End | null): string => (!e ? '' : 'place' in e ? g.specOf(e.place).name : 'the track'), quit = h('button.btn.pale.sq', { 'aria-label': 'Stop laying track', onclick: () => { a.sound.play('close'); a.setMode(null); } }, icon('x'));
    this.part.draw((): Kid => {
      if (this.phase === 'card') { const p = this.plans[this.style] as Plan; return [
        h('div.row', {}, h('div.grow', {}, h('div.lead', {}, `${'place' in this.from! ? name(this.from) : 'The track'} to ${name(this.to)}`), h('div.facts', { style: 'margin-top:3px' }, h('span', {}, icon('ruler'), miles(p.len)), h('span', {}, h('i', { style: `width:13px;height:13px;border-radius:50%;background:#${steepColor(p.steep).getHexString()}` }), steepWord(p.steep)), h('span', {}, icon('clock'), `${clock(runTime(a, p))} by train`), p.bridge > 0 && h('span', {}, icon('bridge'), `${miles(p.bridge)} of bridge`), p.tunnel > 0 && h('span', {}, icon('hill'), `${miles(p.tunnel)} of tunnel`)))),
        h('div.styles', {}, ([['mine', this.drawn ? 'My line' : 'Direct'], ['gentle', 'Gentle'], ['cheap', 'Cheap']] as [Style, string][]).map(([s, label]) => { const q = this.plans[s], ok = typeof q === 'object'; return h(`button.style${this.style === s ? '.on' : ''}`, { disabled: !ok, onclick: () => { this.style = s; a.sound.play('click'); this.show(); this.paint(); } }, label, h('small', {}, ok ? `${money(q.cost)}, ${clock(runTime(a, q))}` : 'No way')); })),
        h('div.row', {}, h('button.btn.pale', { onclick: () => { a.sound.play('close'); this.reset(); } }, 'Cancel'), h('div.grow', {}, pay(a, 'Build', () => p.cost, () => this.lay(), 'btn.red.wide'))),
      ]; }
      if (this.phase === 'done') { const b = this.built!; return [h('div.row', {}, h('div.grow', {}, h('div.lead', {}, 'Track laid'), h('div.tip', {}, 'Undo gives you the full price back.')), quit), h('div.row', {}, h('button.btn.pale', { onclick: () => { a.undo(); this.reset(); } }, icon('undo'), 'Undo'), b.places.length ? h('button.btn.red.grow', { class: () => (taskNow(g)?.id === 'line' ? 'hint' : ''), onclick: () => this.train() }, 'Run a train here') : h('button.btn.grow', { onclick: () => { a.setMode(null); a.sound.play('close'); } }, 'Done'))]; }
      const lead = this.phase === 'hold' ? 'Keep going from the pin' : this.phase === 'draw' ? (this.from ? `From ${name(this.from)}` : 'Lay track') : this.from ? `From ${name(this.from)} to…` : 'Where should track start?', tip = this.say || (this.phase === 'hold' ? 'Drag it, or tap where the track should end.' : this.phase === 'draw' ? 'Let go on a village or on other track.' : this.from ? 'Tap where it should end, or tap the ground to guide it.' : 'Drag from a village, or from track you have.');
      return h('div.row', {}, h('div.grow', {}, h('div.lead', {}, lead), h('div.tip', { class: this.say ? 'bad' : '' }, tip)), this.from && this.phase !== 'draw' && h('button.btn.pale', { onclick: () => { a.sound.play('close'); this.reset(); } }, 'Clear'), quit);
    }); if (this.phase !== 'draw' && a.mode === this) a.layout();
  }
  /** True until the player has touched anything, so the hand can show the way. */
  get idle(): boolean { return this.phase === 'pick' && !this.grab && !this.from; }
}

/** Choosing where a line stops: tap places in the order the train should call at them. */
export class LineMode implements Mode {
  id = 'line'; el = h('section', { id: 'mode', role: 'dialog', 'aria-label': 'Choose stops' }); private part = new Part(this.el); private round: boolean; private say = '';
  constructor(private app: App, private line: number | null, private stops: number[]) { this.round = app.game.s.lines.find((l) => l.id === line)?.round ?? false; this.show(); }
  private get old(): Line | undefined { return this.app.game.s.lines.find((l) => l.id === this.line); }
  private get color(): number { if (this.old) return this.old.color; const used = new Set(this.app.game.s.lines.map((l) => l.color)); let c = 0; while (used.has(c)) c++; return c; }
  end(): void { this.app.showLine(null); this.app.view.overlay.showRings([]); }
  net(): void { this.show(); }
  tap(px: number, py: number): boolean {
    const a = this.app, g = a.game, v = a.view, p = v.pick(px, py); let at = a.labels.hit(px, py), bd = Math.max(2, 34 / v.cell); if (at < 0) for (const q of g.s.places) { const s = g.specOf(q.id), d = Math.hypot(s.x - p.x, s.y - p.y); if (d < bd) { bd = d; at = q.id; } } if (at < 0) return true; this.say = '';
    const last = this.stops[this.stops.length - 1]; if (at === last) { this.stops.pop(); a.sound.play('lift'); } else if (last !== undefined && !g.linked(last, at)) { a.sound.play('no'); this.say = `No track joins ${g.specOf(last).name} and ${g.specOf(at).name} yet.`; } else if (last === undefined && !g.net.station.has(at)) { a.sound.play('no'); this.say = `${g.specOf(at).name} has no track yet.`; }
    else if (at === this.stops[0] && this.stops.length > 2 && g.has('round')) { this.round = true; a.sound.play('snap'); } else if (this.stops.length >= 8) { a.sound.play('no'); this.say = 'Eight stops is as long as a timetable gets.'; } else { this.stops.push(at); a.sound.play('snap'); } this.show(); return true;
  }
  enter(): void { if (this.stops.length > 1) this.done(); }
  private done(): void {
    const a = this.app, g = a.game; if (this.stops.length < 2) { a.sound.play('no'); return; } if (this.line !== null) { const id = this.line; g.setStops(id, this.stops, this.round); a.sound.play('build'); a.setMode(null); a.sheets.open({ k: 'line', id }); return; }
    const had = g.s.lines.find((l) => l.round === this.round && (l.stops.join() === this.stops.join() || l.stops.join() === [...this.stops].reverse().join())), l = had ?? g.addLine(this.stops, this.round); if (!l) return; a.sound.play('build'); a.setMode(null); a.sheets.open({ k: 'builder', id: l.id, ...suggest(g, l.stops) });
  }
  update(): void { this.part.update(); }
  private show(): void {
    const a = this.app, g = a.game, c = LINE_COLORS[this.color % LINE_COLORS.length]; if (this.stops.length < 3) this.round = false; a.showLine({ stops: [...this.stops], round: this.round, color: this.color }); const last = this.stops[this.stops.length - 1];
    a.view.overlay.showRings(g.s.places.filter((p) => (last === undefined ? g.net.station.has(p.id) : p.id !== last && g.linked(last, p.id))).map((p) => ({ ...g.spot(p.id), r: 1.9 })));
    this.part.draw((): Kid => [
      h('div.row', {}, h('div.grow', {}, h('div.lead', {}, this.line === null ? 'New line' : 'Change stops'), h('div.tip', { class: this.say ? 'bad' : '' }, this.say || (this.stops.length ? 'Tap the next stop. Tap the last one again to take it off.' : 'Tap the places a train should call at, in order.'))), h('button.btn.pale.sq', { 'aria-label': 'Close', onclick: () => { a.sound.play('close'); a.setMode(null); } }, icon('x'))),
      this.stops.length > 0 && h('div.sideways', { style: 'margin:0 -10px;padding:2px 10px' }, h('div.stops', {}, this.stops.map((s, i) => [i > 0 && icon('next'), h('span.stop', {}, h('i', { style: `background:${c}` }, String(i + 1)), g.specOf(s).name)]), this.round && [icon('round'), h('span.small.soft.nowrap', {}, 'and round again')])),
      h('div.row', {}, g.has('round') && this.stops.length > 2 && h('button.btn.pale', { onclick: () => { this.round = !this.round; a.sound.play('snap'); this.show(); } }, icon('round'), this.round ? 'There and back' : 'Ring'), this.stops.length > 0 && h('button.btn.pale', { onclick: () => { this.stops.pop(); this.say = ''; a.sound.play('lift'); this.show(); } }, icon('undo'), 'Take off'), h('button.btn.red.grow', { class: this.stops.length < 2 ? 'off' : '', onclick: () => this.done() }, this.line === null ? 'Choose a train' : 'Save the stops')),
    ]); this.el.querySelector('.sideways')?.scrollTo?.({ left: 9999 }); if (a.mode === this) a.layout();
  }
}

/** An open hand that shows the first drag, over and over, until the player has a go. */
export class GoalHand {
  private el: HTMLElement; private t = 0; private on = false;
  constructor(private app: App) { this.el = h('div', { id: 'hand', style: 'display:none', html: '<svg viewBox="0 0 54 54"><path d="M20 7c3.2 0 5 2.2 5 5v12l1.5-.4c1.7-.4 3.3.4 4 1.9 1.7-.8 3.9-.2 4.8 1.5 2.9-.8 5.7 1.2 5.7 4.3V38c0 7-4.5 11.5-12 11.5-5.5 0-8.5-2.5-11-7l-6.5-11.3c-1-1.8-.4-3.9 1.3-4.8 1.6-.8 3.3-.4 4.3 1l-2.1 1.5V12c0-2.8 1.8-5 5-5Z" fill="#fff" stroke="#2b241c" stroke-width="2.4" stroke-linejoin="round"/></svg>' }); app.ui.append(this.el); }
  frame(dt: number): void {
    const a = this.app, m = a.mode, show = a.playing && !a.sheets.modal && m instanceof TrackMode && m.idle && taskNow(a.game)?.id === 'track' && a.game.isOpen(1); if (show !== this.on) { this.on = show; this.t = 0; this.el.style.display = show ? '' : 'none'; } if (!show) return;
    this.t = (this.t + dt / 2.6) % 1; const p = a.game.spot(0), q = a.game.spot(1), k = Math.min(1, Math.max(0, (this.t - 0.16) / 0.6)), e = k * k * (3 - 2 * k), bend = Math.sin(e * Math.PI) * 0.7, x = p.x + (q.x - p.x) * e + bend * 0.5, y = p.y + (q.y - p.y) * e + bend, s = a.view.project(x, y, a.view.ground.height(x, y)), o = this.t < 0.08 ? this.t / 0.08 : this.t > 0.88 ? (1 - this.t) / 0.12 : 1;
    this.el.style.opacity = o.toFixed(2); this.el.style.transform = `translate(${(s.x - 21).toFixed(1)}px,${(s.y - 6).toFixed(1)}px) scale(${this.t > 0.1 && this.t < 0.8 ? 0.92 : 1.06})`;
  }
}
