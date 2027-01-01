import { WARE } from './sim/pedlar.ts';
import { chooseIdea, chooseRegion, goals, HAP, hapText, person, projectOf, type Goal } from './sim/journey.ts';
import { FEAT } from './sim/feats.ts';
import { Game, type GameEvent, type State } from './sim/game.ts';
import { ENGINE, GOODS } from './sim/goods.ts';
import { TIERS } from './sim/places.ts';
import { GIVES } from './sim/stages.ts';
import { STATION } from './sim/net.ts';
import { DT } from './sim/traffic.ts';
import { Booth } from './render/booth.ts';
import { append, type Poly } from './render/curve.ts';
import { GoalHand, TrackMode } from './ui/build.ts';
import { count, money } from './ui/dom.ts';
import { Hover } from './ui/hover.ts';
import { Hud } from './ui/hud.ts';
import { Labels } from './ui/labels.ts';
import { Sheets, type Ref } from './ui/sheets.ts';
import { Input } from './input.ts';
import { MOSSY } from './render/trees.ts';
import { Color } from 'three';
import { LINE_COLORS } from './sim/game.ts';
import { Store, unpack, type Prefs } from './save.ts';
import { Sound } from './sound.ts';
import { View } from './render/view.ts';

/** What the finger is being used for instead of looking around. */
export interface Mode { id: string; el: HTMLElement; down?(x: number, y: number, touch: boolean): boolean; move?(x: number, y: number): void; up?(x: number, y: number): void; cancel?(): void; tap?(x: number, y: number, touch: boolean): boolean; enter?(): void; frame?(dt: number): void; update?(): void; net?(): void; end(): void }

/** Holds the game, the view and the interface together. Everything on the screen looks the game up here, so nothing can point at an old one. */
export class App {
  game!: Game; view!: View; booth!: Booth; store = new Store(); prefs: Prefs; sound = new Sound(); hud!: Hud; sheets!: Sheets; labels!: Labels; input!: Input; hand!: GoalHand; private hover!: Hover; mode: Mode | null = null;
  playing = false; paused = false; hidden = false; speed = 1; follow = 0; seen: Record<string, number> = {}; private acc = 0; private last = 0; private saveAt = 0; private slowAt = 0; private netV = -1; private shownLine = ''; heat = false; slow = 0; dpr = 1; private frames: number[] = []; lastSaveOk = true;

  constructor(private canvas: HTMLCanvasElement, public ui: HTMLElement, public notes: HTMLElement, public labelBox: HTMLElement) { this.prefs = this.store.prefs(); this.speed = 1; }
  start(): void {
    this.sound.build(); this.sound.levels(this.prefs.sound, this.prefs.music); const had = this.store.load(); this.booth = new Booth(); this.game = had ? new Game(had.state) : new Game((Math.random() * 1e9) | 0);
    this.view = new View(this.canvas, this.game, { plain: this.prefs.plain }); this.labels = new Labels(this); this.hud = new Hud(this); this.sheets = new Sheets(this); this.input = new Input(this.canvas, this); this.hand = new GoalHand(this); this.hover = new Hover(this); this.guard(); this.applyPrefs(); this.resize();
    const s = this.game.s.places[0], p = this.game.specOf(s.id); if (had) { const m = this.game.s.marks; if (m.viewD) this.view.look(m.viewX, m.viewY, m.viewD, true); else this.view.look(p.x, p.y, 13, true); } else this.view.look(37.2, 45, 13, true);
    this.hud.title(had ? had.at : 0, this.store.broken); addEventListener('resize', () => this.resize()); addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250)); visualViewport?.addEventListener('resize', () => this.resize());
    for (const n of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) addEventListener(n, () => this.sound.wake(), { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => this.hide(document.hidden)); addEventListener('pagehide', () => this.hide(true)); addEventListener('pageshow', () => this.hide(document.hidden)); addEventListener('freeze', () => this.save());
    requestAnimationFrame((t) => { this.last = t; this.loop(t); });
  }
  private hide(on: boolean): void { this.hidden = on; this.sound.sleep(on); if (on) { this.input.drop(); this.save(); } else { this.last = performance.now(); this.mend(); this.elsewhere(); } }
  /** Another tab has played on with this railway. Show what it saved instead of writing over it. */
  private elsewhere(): boolean { if (!this.store.behind) return false; if (!this.hidden) { this.playing = false; try { sessionStorage.setItem('milkrun.other', '1'); } catch { /* it is only for a friendly word */ } location.reload(); } return true; }
  /** Swaps in another game, as after an import. Everything that was open is closed first. The railway that was on the table is put aside, unless one is there that only a later release can open. */
  replace(state: State | null): void {
    const kept = this.store.kept(); if (this.game.trains.length && (!kept || unpack(kept))) this.store.keep(this.store.export(this.game)); this.store.lead(); this.setMode(null); this.sheets.closeAll(); this.stopFollow(); this.showLine(null); this.heat = false; this.game = state ? new Game(state) : new Game((Math.random() * 1e9) | 0); this.picture(); const p = this.game.specOf(this.game.s.places[0].id); this.view.look(state ? p.x : 37.2, state ? p.y : 45, 13, true); this.applyPrefs(); if (this.playing) this.hud.reset(); else this.play(); this.save();
  }
  /** Puts up a new canvas and builds the railway on it again. */
  private picture(): void {
    this.view.dispose(); const fresh = this.canvas.cloneNode() as HTMLCanvasElement; this.canvas.replaceWith(fresh); this.canvas = fresh; this.view = new View(this.canvas, this.game, { plain: this.prefs.plain }); this.input = new Input(this.canvas, this); this.guard(); this.labels.clear(); this.netV = -1; this.shownLine = ''; this.resize();
  }
  /** A phone may take the graphics away from a page that was in the background. The railway is then drawn afresh, and the game and its panels stay as they were. */
  private guard(): void { const c = this.canvas; c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (c !== this.canvas) return; this.view.gone = true; setTimeout(() => this.mend(), 300); }); }
  private mend(): void { if (this.hidden || !this.view.lost) return; const at = { ...this.view.at }; this.setMode(null); this.picture(); this.view.look(at.x, at.y, at.d, true); this.view.still = this.prefs.still; }
  applyPrefs(): void { this.view.still = this.prefs.still; document.body.classList.toggle('still', this.prefs.still); this.sound.levels(this.prefs.sound, this.prefs.music); this.view.plain(this.prefs.plain); this.store.setPrefs(this.prefs); }
  play(): void { if (this.playing || this.elsewhere()) return; this.playing = true; this.sound.wake(); void navigator.storage?.persist?.().catch(() => false); this.hud.begin(); this.layout(); this.intro(); }
  /** On an empty table, the two villages of the first task are in view. */
  private intro(): void { if (!this.playing || this.game.net.segs.size) return; const a = this.game.specOf(0), b = this.game.specOf(1); this.view.show(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y), this.wide ? 11 : 9); }
  save(): void { if (!this.game || !this.playing || this.elsewhere()) return; const m = this.game.s.marks; m.viewX = this.view.at.x; m.viewY = this.view.at.y; m.viewD = this.view.at.d; const ok = this.store.save(this.game); if (!ok && this.lastSaveOk) this.hud.note({ title: 'This browser will not save', text: 'Its storage is full or turned off. Export your railway in Settings to keep it.', long: true }); this.lastSaveOk = ok; }

  // ---- Time ----

  get running(): boolean { return this.playing && !this.paused && !this.hidden && !this.sheets.modal; }
  togglePause(on = !this.paused): void { this.paused = on; this.sound.play('click'); this.hud.update(); }
  setSpeed(n: number): void { this.speed = n; this.paused = false; this.sound.play('click'); this.hud.update(); }
  private loop(t: number): void {
    requestAnimationFrame((n) => this.loop(n)); const dt = Math.min(0.1, Math.max(0, (t - this.last) / 1000)); this.last = t; if (this.hidden || !dt) return; this.frame(dt, t);
  }
  frame(dt: number, t: number): void {
    if (this.running) { this.acc += dt * this.speed; let n = 0; while (this.acc >= DT && n < 12) { this.game.step(); this.acc -= DT; n++; } if (n >= 12) this.acc = 0; }
    if (this.game.events.length) this.hear(this.game.events.splice(0));
    if (this.game.net.version !== this.netV) { this.netV = this.game.net.version; this.view.refresh(); this.mode?.net?.(); }
    if (this.follow) { const w = this.view.trains.where(this.follow); if (w && this.game.trains.some((q) => q.id === this.follow)) { if (w.x) this.view.look(w.x, w.y, this.view.at.d); } else this.stopFollow(); }
    this.mode?.frame?.(dt); this.view.frame(dt, this.running ? this.acc / DT : 0, this.running, this.running ? this.speed : 0); this.labels.frame(dt); this.hand.frame(dt); this.hover.frame(t); this.sound.tick();
    if (t - this.slowAt > 200) { this.slowAt = t; this.update(); } if (this.playing && t - this.saveAt > 12000 && !this.input.busy) { this.saveAt = t; this.save(); } this.pace(dt);
  }
  /** Five times a second: numbers, bars and anything else that can wait a moment. */
  update(): void { this.sound.scene(this.game.season, this.game.night); this.hud.update(); this.sheets.update(); this.labels.update(); this.mode?.update?.(); this.routes(); if (this.game.s.tick % 10 < 3) this.view.refresh(); }
  /** Draws a little less finely when the phone cannot keep up, and more finely again when it can. */
  private pace(dt: number): void {
    this.frames.push(dt); if (this.frames.length < 90) return; const f = this.frames.sort((a, b) => a - b), mid = f[45]; this.frames = []; const top = Math.min(3, devicePixelRatio), low = Math.min(top, 1.25); let d = this.dpr;
    if (mid > 1 / 46) d = Math.max(low, d - 0.25); else if (mid < 1 / 57 && d < top && this.slow++ > 20) { this.slow = 0; d = Math.min(top, d + 0.25); } if (d !== this.dpr) { this.dpr = d; this.view.resize(innerWidth, innerHeight, d); }
  }

  // ---- The screen ----

  get wide(): boolean { return innerWidth > innerHeight; }
  resize(): void { if (!this.view) return; if (this.dpr === 1 || this.dpr > devicePixelRatio) this.dpr = Math.min(devicePixelRatio, innerWidth * innerHeight > 1.1e6 ? 1.75 : 2.5); this.view.resize(innerWidth, innerHeight, this.dpr); this.layout(); this.intro(); }
  /** Tells the camera which edges are covered, so what matters stays in the open part. */
  layout(): void {
    if (!this.view || !this.hud) return; const box = (el: HTMLElement | null) => (el && !el.classList.contains('away') ? el.getBoundingClientRect() : null), w = innerWidth, h = innerHeight; let top = 0, right = 0, bottom = 0, left = 0;
    if (this.playing) {
      const g = box(this.hud.goalsEl), t = box(this.hud.toolsEl), s = box(this.sheets.el), m = box(this.mode?.el ?? null), bar = this.hud.topEl.getBoundingClientRect(); top = bar.bottom;
      if (this.wide) { left = g ? g.right : 0; right = Math.max(t ? w - t.left : 0, s ? w - s.left : 0); if (m) bottom = 0; if (m) right = Math.max(right, w - m.left); top *= 0.6; } else { if (g) top = g.bottom; if (t) bottom = h - t.top; if (s) bottom = Math.max(bottom, s.height); if (m) bottom = Math.max(bottom, m.height + 12); }
    }
    this.view.cover({ top, right: Math.min(right, w * 0.6), bottom: Math.min(bottom, h * 0.62), left: Math.min(left, w * 0.4) }); if (this.sheets.modal) this.view.cover({}); this.hud.place();
  }
  stopFollow(): void { if (this.follow) { this.follow = 0; this.hud.update(); } }
  goTo(place: number, d = Math.min(this.view.at.d, 12)): void { this.stopFollow(); const p = this.game.specOf(place); this.view.look(p.x, p.y, Math.max(7, d)); }

  // ---- What the finger is for ----

  setMode(m: Mode | null): void { if (this.mode) { this.mode.end(); this.mode.el.remove(); } this.mode = m; if (m) { this.sheets.close(); this.ui.append(m.el); } this.hud.chrome(); this.layout(); if (m) this.intro(); }
  openTrack(from?: number): void { if (this.mode?.id === 'track') { this.setMode(null); this.sound.play('close'); return; } this.sound.play('open'); this.setMode(new TrackMode(this, from)); }
  toggle(k: string): void { if (this.sheets.top?.k === k) { this.sheets.close(); this.sound.play('close'); } else { this.setMode(null); this.sheets.open({ k }); } }
  escape(): void { if (this.sheets.modal) this.sheets.dismiss(); else if (this.mode) { this.setMode(null); this.sound.play('close'); } else if (this.sheets.top) { this.sheets.close(); this.sound.play('close'); } else if (this.follow) this.stopFollow(); }
  undo(): void { if (this.game.undo()) { this.sound.play('undo'); this.hud.note({ title: 'Undone', text: 'You have the full price back.', icon: 'undo' }); } else { this.sound.play('no'); this.hud.note({ title: 'Nothing to undo', text: 'Only fresh work can be taken back.' }); } }

  /** A tap on the world: trains first, then small surprises, places and track. */
  tap(px: number, py: number, touch = true): void {
    const v = this.view, g = this.game, p = v.pick(px, py), train = this.trainAt(px, py, touch ? 26 : 16); if (train) { this.openTrain(train); return; }
    const near = (x: number, y: number, h: number, r: number) => { const q = v.project(x, y, h); return Math.hypot(q.x - px, q.y - py) < Math.max(22, r * v.cell); };
    if (v.geese.some((q) => near(q.x, q.y, 0, 0.4))) { this.sound.play('honk'); g.count('goose'); return; }
    if (g.s.stage >= 3 && !g.s.count.mossy && near(MOSSY[0], MOSSY[1], g.land.smoothH(...MOSSY) + 0.2, 0.6)) { this.foundMossy(); return; }
    const sign = this.labels.hit(px, py); if (sign >= 0) { this.openPlace(sign); return; }
    const works = v.towns.layoutOf(0)?.items.find((i) => i.id === 'works'); if (works && Math.hypot(works.x + 0.8 - p.x, works.y - p.y) < 0.75) { this.sound.play('moo'); g.count('cow'); this.labels.heart(works.x + 0.8, works.y, works.h + 0.3); return; }
    if (v.cell > 24) for (const q of g.s.places) { const y = v.towns.layoutOf(q.id)?.yard; if (!y || q.people < 1) continue; const a = (p.x - y.x) * y.dx + (p.y - y.y) * y.dy, b = (p.x - y.x) * y.nx + (p.y - y.y) * y.ny; if (Math.abs(a) < 1.6 && b > 0.2 && b < 0.8) { this.sound.play('hello'); g.count('wave'); this.labels.heart(p.x, p.y, y.h + 0.35); this.openPlace(q.id); return; } }
    const at = this.groundAt(px, py, touch ? 24 : 14); if (at && 'seg' in at) { this.sound.play('open'); this.sheets.open({ k: 'track', id: at.seg, i: at.i }); } else if (at) this.openPlace(at.place); else if (this.sheets.top) { this.sheets.close(); this.sound.play('close'); }
  }
  /** The train under a point on the screen, or 0. */
  trainAt(px: number, py: number, reach: number): number {
    const v = this.view; let best = 0, bd = reach; for (const t of this.game.trains) { const w = v.trains.where(t.id); if (!w || (t.slot === 101 && t.phase !== 'run')) continue; const long = t.len / 2; for (const s of [-0.7, 0, 0.7]) { const q = v.project(w.x + Math.cos(w.yaw) * long * s, w.y - Math.sin(w.yaw) * long * s, w.h + 0.2), d = Math.hypot(q.x - px, q.y - py); if (d < bd) { bd = d; best = t.id; } } } return best;
  }
  /** The place or the piece of track under a point on the screen. */
  groundAt(px: number, py: number, reach: number): { place: number } | { seg: number; i: number } | null {
    const g = this.game, p = this.view.pick(px, py), t = this.trackAt(p.x, p.y, reach); let place = -1, pd = 2.9; for (const q of g.s.places) { const s = g.specOf(q.id), d = Math.hypot(s.x - p.x, s.y - p.y); if (d < pd) { pd = d; place = q.id; } }
    return t && g.net.segs.get(t.seg)!.type !== STATION && !(place >= 0 && pd < 1.8) ? t : place >= 0 ? { place } : null;
  }
  /** The nearest piece of track to a point on the ground. */
  trackAt(x: number, y: number, px: number): { seg: number; i: number } | null { let best: { seg: number; i: number } | null = null, bd = Math.max(0.55, px / this.view.cell); for (const s of this.game.net.segs.values()) for (let i = 0; i <= s.kinds.length; i++) { const d = Math.hypot(s.pts[i * 2] - x, s.pts[i * 2 + 1] - y); if (d < bd) { bd = d; best = { seg: s.id, i }; } } return best; }
  openPlace(id: number): void { this.sound.play('open'); this.sheets.open({ k: 'place', id }); this.goTo(id, Math.min(this.view.at.d, 13)); }
  openTrain(id: number): void { const t = this.game.trains.find((q) => q.id === id); if (!t) return; this.sound.toot(t.engine, 0.7); if (this.sheets.top?.k === 'train' && this.sheets.top.id === id) this.game.count('toot'); this.sheets.open({ k: 'train', id }); this.follow = id; }
  private foundMossy(): void { const g = this.game; g.count('mossy'); this.sound.toot('mossy'); this.sound.play('grow'); g.net.version++; this.sheets.pop({ k: 'found' }); }

  // ---- Lines on the map ----

  /** The way a line runs, as one smooth ribbon. */
  poly(stops: number[], round: boolean): Poly[] { const g = this.game, out: Poly[] = [], n = round && stops.length > 2 ? stops.length : stops.length - 1; for (let i = 0; i < n; i++) { const a = stops[i], b = stops[(i + 1) % stops.length], r = a === b ? null : g.traffic.route(a, b, false) ?? g.traffic.route(a, b, true); if (!r) continue; const p: Poly = { p: [], cum: [] }; for (const s of r) append(p, g.net.segs.get(s.seg)!, s.rev); if (p.cum.length > 1) out.push(p); } return out; }
  private line: { stops: number[]; round: boolean; color: number } | null = null;
  showLine(l: { stops: number[]; round: boolean; color: number } | null): void { this.line = l; this.routes(); }
  private routes(): void {
    const g = this.game, hot = this.heat ? Math.floor(g.time / 2) : 0, key = `${this.line ? `${this.line.stops}|${this.line.round}|${this.line.color}` : ''}|${this.heat ? hot : ''}|${g.net.version}`; if (key === this.shownLine) return; this.shownLine = key;
    if (this.line) { const c = new Color(LINE_COLORS[this.line.color % LINE_COLORS.length]); this.view.overlay.showRoutes(this.poly(this.line.stops, this.line.round).map((poly) => ({ poly, color: () => c, width: 0.42, lift: 0.14 }))); return; }
    if (!this.heat) { this.view.overlay.showRoutes(null); return; }
    const top = Math.max(20, ...g.traffic.hot.track.values()), cool = new Color('#4fa36a'), warm = new Color('#e8b021'), red = new Color('#d8342a'); this.view.overlay.showRoutes([...g.net.segs.values()].filter((s) => s.type !== STATION).map((s) => { const k = Math.min(1, (g.traffic.hot.track.get(s.id) ?? 0) / top), c = k < 0.5 ? cool.clone().lerp(warm, k * 2) : warm.clone().lerp(red, k * 2 - 1), poly: Poly = { p: [], cum: [] }; append(poly, s, false); return { poly, color: () => c, width: 0.3 + k * 0.3, lift: 0.14 }; }));
  }

  // ---- What the game has to say ----

  private hear(events: GameEvent[]): void {
    const g = this.game, B = this.view.box, on = (id: number) => { const p = g.specOf(id); return p.x > B.x0 - 1 && p.x < B.x1 + 1 && p.y > B.y0 - 1 && p.y < B.y1 + 1; }, near = Math.min(1, 9 / this.view.at.d); const sales = new Map<string, { place: number; g: string; money: number; n: number }>();
    for (const e of events) switch (e.t) {
      case 'sale': { const k = `${e.train}:${e.place}`, s = sales.get(k); if (s) { if (e.money > s.money) s.g = e.g; s.money += e.money; s.n += e.n; } else sales.set(k, { place: e.place, g: e.g, money: e.money, n: e.n }); break; }
      case 'arrive': if (on(e.place) && near > 0.4) this.sound.play('arrive', near); break;
      case 'depart': if (on(e.place) && near > 0.45) this.sound.play('depart', near); break;
      case 'grow': this.sound.play('grow'); this.hud.note({ title: `${g.specOf(e.place).name} is a ${TIERS[e.tier].toLowerCase()} now`, text: e.tier === 1 ? 'Passengers will come to the station.' : e.tier === 2 ? 'It has a market, and letters to send.' : 'It buys more of everything, for more.', pic: this.booth.thing(e.tier === 1 ? 'platform' : e.tier === 2 ? 'stall' : 'city') }); this.view.sparkle(g.specOf(e.place).x, g.specOf(e.place).y); break;
      case 'open': this.hud.note({ title: `${g.specOf(e.place).name} is on the map`, text: g.specOf(e.place).line, pic: this.booth.work(g.specOf(e.place).look) }); break;
      case 'task': this.sound.play('task'); this.hud.taskDone(e.text, e.pay); break;
      case 'give': { const v = GIVES[e.id]; if (v) this.hud.note({ title: `New: ${v[0]}`, text: v[1], pic: this.givePic(e.id) }); break; }
      case 'letter': { const who = person(g, e.who); this.sound.play('letter'); this.hud.note({ title: `${who.name}, ${who.role[0].toLowerCase()}${who.role.slice(1)}`, text: e.text, pic: this.booth.person(who.id, who.look), long: true }); break; }
      case 'job': { const who = person(g, e.job.who); if (e.ok) { this.sound.play('job'); this.hud.note({ title: `Thank you from ${who.name.split(' ')[0]}`, text: `${money(e.job.pay)}${e.job.gift ? ' and a present' : ''}`, pic: this.booth.person(who.id, who.look) }); } else this.hud.note({ title: `${who.name.split(' ')[0]} found another way`, text: 'No harm done. There will be other jobs.', pic: this.booth.person(who.id, who.look) }); break; }
      case 'offer': this.sound.play('offer', 0.8); break;
      case 'cart': { const w = WARE[e.id]; if (w) { this.sound.play('offer'); this.hud.note({ title: 'Pim Barrow is here', text: `${w.name}. Look at the job board.`, pic: this.warePic(w.id) }); } break; }
      case 'soon': case 'now': { const h = HAP[e.hap.id]; if (e.t === 'now') this.sound.play('bell'); this.hud.note({ title: e.t === 'soon' ? `Soon: ${h.name.toLowerCase()}` : h.name, text: `${hapText(g, e.hap)} ${e.t === 'soon' ? h.tip : ''}`, pic: this.booth.thing(h.icon), long: true }); break; }
      case 'feat': { const f = FEAT[e.id]; this.sound.play('feat'); this.hud.note({ title: f.name, text: f.gift ? `${f.text} Something new is waiting.` : f.text, pic: this.booth.thing(f.icon) }); break; }
      case 'part': this.sound.play('grow'); this.view.refresh(); this.view.sparkle(g.specOf(e.place).x, g.specOf(e.place).y); this.hud.note({ title: `All the ${GOODS[e.good].name.toLowerCase()} is there`, text: e.left ? `${e.left} more load${e.left === 1 ? '' : 's'} to complete for ${e.name.replace(/^The /, 'the ')}.` : `Everything for ${e.name.replace(/^The /, 'the ')} has arrived.`, pic: this.booth.thing(e.good) }); break;
      case 'loan': this.sound.play('no'); this.hud.note({ title: `The Co-op lends you ${money(e.sum)}`, text: 'It keeps 15% of your takings until it is paid back.', pic: this.booth.thing('purse'), long: true }); break;
      case 'milestone': this.milestone(e.stage, e.name); break;
      case 'stage': this.sound.play('cloth'); break;
      case 'region': this.sound.play('cloth'); { const r = g.s.regions[e.n - 1]; if (r) { const p = r.places[0]; this.view.look(p.x, p.y, 22); this.hud.note({ title: r.name, text: 'Join it to your railway to begin.', pic: this.booth.thing('map'), long: true }); } } break;
      default: break;
    }
    for (const s of sales.values()) { if (on(s.place)) { this.labels.cash(s.place, s.money, s.g); this.sound.sale(s.money, 0.5 + near * 0.5); } }
  }
  /** What is on the pedlar's cart, as a picture. */
  warePic(id: string): string { const [kind, what] = id.split(':'); return kind === 'hat' ? this.booth.hat(what) : kind === 'paint' ? this.booth.engine('plum', +what) : this.booth.thing(`deco/${what}`); }
  givePic(id: string): string { if (ENGINE[id]) return this.booth.engine(id); return this.booth.thing({ coach: 'people', jobs: 'letter', platform: 'platform', box: 'signal', crane: 'crane', cool: 'icehouse', double: 'track', shed: 'shed', mail: 'mail', table: 'table', round: 'round', garden: 'garden', stone: 'bridge', tunnel: 'tunnel', plough: 'snow', inn: 'inn', cap4: 'platform', well: 'well', post: 'postoffice', works: 'workshop', arcade: 'arcade', hotel: 'hotel', diner: 'diner', rails: 'track', big: 'big', long: 'long', chill: 'chill', sleeper: 'sleeper', tune: 'workshop', hold: 'watch', fete: 'tent', crane2: 'crane', works2: 'workshop' }[id] ?? 'flag'); }
  /** The big moment at the end of a stage. */
  private milestone(stage: number, name: string): void { this.setMode(null); this.sheets.closeAll(); this.stopFollow(); this.sound.play('milestone'); const g = this.game, last = g.s.deco[g.s.deco.length - 1]; this.view.refresh(); if (last) { const at = this.view.towns.layoutOf(last[1])?.items.find((i) => i.id === `d:${last[0]}`), p = g.specOf(last[1]); this.view.look(at?.x ?? p.x, at?.y ?? p.y, 6.5); this.view.party(at?.x ?? p.x, at?.y ?? p.y); } setTimeout(() => this.sheets.pop({ k: 'milestone', stage, name }), this.prefs.still ? 300 : 2600); }
  /** After a milestone there is an idea to pick, and past the mountain a land to choose. */
  nextCard(): void { if (this.game.s.ideaCards.length) this.sheets.pop({ k: 'ideas' }); else if (this.game.s.regionCards.length) this.sheets.pop({ k: 'regions' }); }
  pickIdea(id: string): void { if (chooseIdea(this.game, id)) { this.sound.play('feat'); this.sheets.dismiss(); if (this.game.s.regionCards.length) this.sheets.pop({ k: 'regions' }); } }
  pickRegion(i: number): void { if (chooseRegion(this.game, i)) { this.sheets.dismiss(); this.save(); } }
  /** The monument that is being worked towards. */
  dreamDeco(): string { return projectOf(this.game)?.deco ?? 'clock'; }
  goals(): Goal[] { return goals(this.game); }
  goodName(id: string): string { return GOODS[id].name; }
  count = count;
  open(ref: Ref): void { this.sound.play('open'); this.sheets.open(ref); }
}
