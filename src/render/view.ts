import { BoxGeometry, Color, DirectionalLight, Group, HemisphereLight, Matrix4, Mesh, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer } from 'three';
import type { Game } from '../sim/game.ts';
import { TABLE } from '../sim/land.ts';
import { FOLK, GOOSE } from './buildings.ts';
import { ENGINE_MODELS } from './engines.ts';
import { EMBLEM } from './things.ts';
import { kit } from './kit.ts';
import { Ground } from './ground.ts';
import { roomLight } from './light.ts';
import { noiseTexture, toyMaterial, U, woodMaterial } from './materials.ts';
import { glowMaterial, Pool, Puffs } from './pool.ts';
import { Towns } from './town.ts';
import { Tracks } from './track.ts';
import { Trains } from './trains.ts';
import { MOSSY, Trees } from './trees.ts';
import { Overlay } from './overlay.ts';
import { Fest } from './fest.ts';
import { Bits } from './bits.ts';
import { append, type Poly } from './curve.ts';

const PITCH = (43 * Math.PI) / 180, FOV = 26;
/** Light through the day: time, sun color, sun strength, sky color, sky strength. */
const LIGHT: [number, string, number, string, number][] = [
  [0, '#8fa6ef', 1.15, '#5a6fb8', 0.85], [0.13, '#8fa6ef', 1.15, '#5a6fb8', 0.85], [0.2, '#ffab7a', 2.2, '#a59ac0', 0.6], [0.28, '#ffd9a6', 3.1, '#cfdcf2', 0.6], [0.5, '#fff0d6', 3.6, '#d4e4ff', 0.62], [0.68, '#ffe0ae', 3.3, '#d6dcf0', 0.6], [0.78, '#ff9d62', 2.6, '#b59cc0', 0.6], [0.86, '#8fa6ef', 1.15, '#5a6fb8', 0.85], [1, '#8fa6ef', 1.15, '#5a6fb8', 0.85],
];
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const CLOTHES = ['#c9483c', '#3f7fb5', '#e2a63a', '#4f8f5a', '#7c589c', '#d98a9a', '#4b5568', '#e8dcc0'].map((c) => new Color(c));

export class View {
  gl: WebGLRenderer; scene = new Scene(); cam = new PerspectiveCamera(FOV, 1, 0.5, 160); overlay: Overlay;
  ground: Ground; tracks: Tracks; towns: Towns; trains: Trains; trees: Trees; puffs = new Puffs();
  /** Where the camera looks, and where it is on its way to. `d` is how many cells fit across the short side of the free area. */
  at = { x: 38, y: 45, d: 11 }; private to = { x: 38, y: 45, d: 11 }; w = 1; h = 1; dpr = 1; private flying = false;
  /** Screen edges covered by panels. The view is centred in what is left. */
  inset = { top: 0, right: 0, bottom: 0, left: 0 }; private shown = { top: 0, right: 0, bottom: 0, left: 0 };
  private sun = new DirectionalLight(0xffffff, 3); private sky = new HemisphereLight(0xcfe3ff, 0x8a7a5a, 1); private world = new Group(); private mat = toyMaterial(); private folk: Pool; private flock: Pool; private relic = new Group(); /** Things that can be found and tapped. */ geese: { x: number; y: number }[] = []; private glow: Pool; private bits: Bits; private fest: Fest; private version = -1; private stage = 0; private tables = 0; private frameWood = new Group();
  box = { x0: 0, y0: 0, x1: 1, y1: 1 }; still = false; season = { snow: 0, autumn: 0, spring: 0 }; private clock = 0; private smokeAt = 0;
  constructor(public canvas: HTMLCanvasElement, public game: Game, opts: { plain?: boolean } = {}) {
    this.gl = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); this.gl.toneMapping = NeutralToneMapping; this.gl.toneMappingExposure = 0.92; this.gl.shadowMap.enabled = !opts.plain; this.gl.shadowMap.type = PCFShadowMap;
    noiseTexture(); this.scene.environment = roomLight(this.gl); this.scene.environmentIntensity = 0.55; this.scene.background = new Color('#2b211b');
    const s = this.sun.shadow; s.mapSize.set(2048, 2048); s.bias = -0.0006; s.normalBias = 0.022; s.radius = 2.4; this.sun.castShadow = true; this.scene.add(this.sun, this.sun.target, this.sky, this.world);
    const floor = new Mesh(new PlaneGeometry(600, 600), woodMaterial(0x6b4a33, 0.35)); floor.rotation.x = -Math.PI / 2; floor.position.y = -26; this.scene.add(floor);
    this.ground = new Ground(game); const h = (x: number, y: number) => this.ground.height(x, y);
    this.tracks = new Tracks(game, this.mat, h); this.towns = new Towns(game, this.mat, h); this.trains = new Trains(game, this.mat, this.puffs); this.trees = new Trees(game, this.mat, h); this.overlay = new Overlay(game, h);
    this.world.add(this.ground.group, this.tracks.group, this.towns.group, this.trees.group, this.trains.group, this.puffs.points, this.frameWood, this.overlay.group);
    this.folk = new Pool(this.world, FOLK, this.mat, 64); this.flock = new Pool(this.world, GOOSE, this.mat, 8);
    { const [x, y] = MOSSY, old = new Mesh(ENGINE_MODELS.mossy.body, this.mat), k = kit((q) => { for (const [a, b, s] of [[0.42, 0.2, 0.36], [-0.38, 0.22, 0.42], [0.1, 0.3, 0.3], [-0.1, -0.26, 0.4], [0.45, -0.14, 0.32]]) q.at(a, 0, b, () => EMBLEM.fern(q), 0, a * 300, 0, s); q.blob(-0.2, 0.43, 0, 0.09, { c: '#6f9a3e', rough: 0.97 }, 2, 0.2, 6, 0.5); q.blob(0.05, 0.33, 0.02, 0.07, { c: '#7fa845', rough: 0.97 }, 4, 0.2, 6, 0.5); }), fern = new Mesh(k, this.mat); old.rotation.z = -0.1; old.position.y = -0.04; old.castShadow = old.receiveShadow = fern.receiveShadow = true; this.relic.add(old, fern); this.relic.position.set(x, 0, y); this.relic.rotation.y = 0.5; this.relic.visible = false; this.world.add(this.relic); } const q = new PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2); this.glow = new Pool(this.world, q, glowMaterial(), 64, false, false); this.glow.mesh.renderOrder = 4;
    this.bits = new Bits(this.world, this.mat); this.fest = new Fest(this.world, this.mat); this.refresh(true);
  }
  /** Lights up one piece of track, or none. */
  mark(seg: number): void { const s = this.game.net.segs.get(seg); if (!s) { this.overlay.showMark(null); return; } const poly: Poly = { p: [], cum: [] }; append(poly, s, false); const c = new Color('#e0a63a'); this.overlay.showMark([{ poly, color: () => c, width: 0.42, lift: 0.15 }]); }
  /** A plainer picture for phones that need it. */
  plain(on: boolean): void { this.sun.castShadow = !on; this.gl.shadowMap.enabled = !on; this.puffs.points.visible = !on; }
  /** Whether the phone has taken the graphics away. */
  get lost(): boolean { return this.gone || this.gl.getContext().isContextLost(); }
  /** Once the graphics were gone this view is done for, even if they come back, because most models are kept only there. */
  gone = false;
  dispose(): void { this.scene.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose(); }); this.gl.dispose(); this.gl.forceContextLoss(); }
  /** A handful of paper for a place that has grown, and a whole hatful for a milestone. */
  sparkle(x: number, y: number): void { if (!this.still) this.bits.burst(x, y, this.ground.height(x, y) + 0.5, 26, 2.6, 1); }
  party(x: number, y: number): void { if (this.still) return; const h = this.ground.height(x, y); for (const [a, b, t] of [[0, 0, 0], [-1.2, 0.8, 350], [1.2, 0.8, 700], [0, 0.5, 1300]]) setTimeout(() => this.bits.burst(x + a, y + b, h + 0.5, 44, 3.8, 1.5), t); }
  /** Brings every model in line with the game after something was built or opened. */
  refresh(all = false): void {
    const g = this.game; if (!all && this.version === g.net.version && this.stage === g.s.stage && this.tables === g.s.tables.length) { this.towns.update(); this.trees.plant(); return; }
    if (this.stage && g.s.stage !== this.stage) this.ground.lift();
    this.ground.setTrack(); this.ground.update(); this.tracks.update(); this.towns.update(all); this.trees.plant(); if (this.tables !== g.s.tables.length) this.rim();
    this.relic.visible = g.s.stage >= 3 && !g.s.count.mossy; this.relic.position.y = this.ground.height(...MOSSY);
    this.version = g.net.version; this.stage = g.s.stage; this.tables = g.s.tables.length;
  }
  private rim(): void {
    const wood = new MeshStandardMaterial({ color: 0x7a4b2c, roughness: 0.4 }); for (const c of [...this.frameWood.children]) this.frameWood.remove(c);
    this.ground.edges((x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0) + 1.1, m = new Mesh(new BoxGeometry(len, 0.75, 0.55), this.ground.woodwork ?? wood), nx = (z1 - z0) / (len - 1.1), nz = -(x1 - x0) / (len - 1.1); const out = this.game.land.has((x0 + x1) / 2 + nx, (z0 + z1) / 2 + nz) ? -1 : 1;
      m.position.set((x0 + x1) / 2 + nx * out * 0.28, -0.42, (z0 + z1) / 2 + nz * out * 0.28); m.rotation.y = -Math.atan2(z1 - z0, x1 - x0); m.castShadow = m.receiveShadow = true; this.frameWood.add(m);
    });
  }

  // ---- Camera ----

  resize(w: number, h: number, dpr: number): void { this.w = w; this.h = h; this.dpr = dpr; this.gl.setPixelRatio(dpr); this.gl.setSize(w, h, false); this.puffs.mat.uniforms.uScale.value = (h * dpr) / (2 * Math.tan((FOV * Math.PI) / 360)); this.place(); }
  /** Distance of the camera for a number of cells across the free area. */
  private far(): number { const f = this.free(), short = Math.min(f.w, f.h * 1.05); return (this.at.d * this.h) / (short * 2 * Math.tan((FOV * Math.PI) / 360)); }
  private free(): { x: number; y: number; w: number; h: number } { const i = this.shown, w = Math.max(120, this.w - i.left - i.right), h = Math.max(120, this.h - i.top - i.bottom); return { x: i.left + w / 2, y: i.top + h / 2, w, h }; }
  /** The free area once the panels have finished moving. */
  private freeTo(): { w: number; h: number } { const i = this.inset; return { w: Math.max(120, this.w - i.left - i.right), h: Math.max(120, this.h - i.top - i.bottom) }; }
  private place(): void {
    const d = this.far(), f = this.free(), c = this.cam, gy = Math.max(0, this.game.land.smoothH(this.at.x, this.at.y)) * 0.6; c.aspect = this.w / this.h;
    c.position.set(this.at.x, gy + Math.sin(PITCH) * d, this.at.y + Math.cos(PITCH) * d); c.lookAt(this.at.x, gy, this.at.y); c.near = Math.max(0.5, d * 0.3); c.far = d * 2.6 + 30; c.setViewOffset(this.w, this.h, this.w / 2 - f.x, this.h / 2 - f.y, this.w, this.h); c.updateMatrixWorld();
    const a = this.ground3(0, 0, 0), b = this.ground3(this.w, 0, 0), e = this.ground3(0, this.h, 0), g = this.ground3(this.w, this.h, 0); this.box = { x0: Math.min(a.x, e.x), x1: Math.max(b.x, g.x), y0: Math.min(a.y, b.y), y1: Math.max(e.y, g.y) };
  }
  private ground3(px: number, py: number, level: number): { x: number; y: number } { v.set((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, 0.5).unproject(this.cam).sub(this.cam.position); const t = (level - this.cam.position.y) / Math.min(-1e-3, v.y); return { x: this.cam.position.x + v.x * t, y: this.cam.position.z + v.z * t }; }
  /** The point on the ground under a point on the screen. */
  pick(px: number, py: number): { x: number; y: number } {
    v.set((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, 0.5).unproject(this.cam).sub(this.cam.position).normalize(); const o = this.cam.position; let t = (4 - o.y) / v.y, last = t;
    for (let i = 0; i < 60; i++) { const y = o.y + v.y * t, g = this.ground.height(o.x + v.x * t, o.z + v.z * t); if (y <= g) { for (let k = 0; k < 6; k++) { const m = (last + t) / 2; if (o.y + v.y * m <= this.ground.height(o.x + v.x * m, o.z + v.z * m)) t = m; else last = m; } break; } last = t; t += 0.22; }
    return { x: o.x + v.x * t, y: o.z + v.z * t };
  }
  project(x: number, y: number, h: number): { x: number; y: number; ok: boolean } { v.set(x, h, y).project(this.cam); return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h, ok: v.z < 1 }; }
  /** Pixels one cell takes up across the screen. */
  get cell(): number { const f = this.free(); return Math.min(f.w, f.h * 1.05) / this.at.d; }
  private hold(): void {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const t of this.game.land.tables) { x0 = Math.min(x0, t.tx * TABLE); y0 = Math.min(y0, t.ty * TABLE); x1 = Math.max(x1, (t.tx + 1) * TABLE); y1 = Math.max(y1, (t.ty + 1) * TABLE); }
    this.to.d = Math.min(this.widest, Math.max(5, this.to.d)); // Not much more than the frame of the table shows, unless the whole table fits.
    const f = this.freeTo(), unit = Math.min(f.w, f.h * 1.05) / this.to.d, hw = f.w / 2 / unit, hh = f.h / 2 / unit / 0.72, keep = (v: number, a: number, b: number, half: number) => { const m = Math.max(0.4, half * 0.74); return b - a < m * 2 ? Math.min(b, Math.max(a, v)) : Math.min(b - m, Math.max(a + m, v)); };
    this.to.x = keep(this.to.x, x0, x1, hw); this.to.y = keep(this.to.y, y0, y1, hh);
  }
  widest = 46;
  /** Moves the ground with the finger. */
  drag(px0: number, py0: number, px1: number, py1: number): void { const a = this.ground3(px0, py0, 0.3), b = this.ground3(px1, py1, 0.3); this.at.x += a.x - b.x; this.at.y += a.y - b.y; this.to.x = this.at.x; this.to.y = this.at.y; this.to.d = this.at.d; this.hold(); this.at.x = this.to.x; this.at.y = this.to.y; this.flying = false; this.place(); }
  zoom(k: number, px: number, py: number, now = true): void { const a = this.ground3(px, py, 0.3); this.to.d = this.at.d / k; this.hold(); this.at.d = this.to.d; this.place(); const b = this.ground3(px, py, 0.3); this.at.x += a.x - b.x; this.at.y += a.y - b.y; this.to.x = this.at.x; this.to.y = this.at.y; this.hold(); this.at.x = this.to.x; this.at.y = this.to.y; this.flying = !now; this.place(); }
  look(x: number, y: number, d = this.to.d, jump = false): void { this.to = { x, y, d }; this.hold(); if (jump) { this.at = { ...this.to }; this.shown = { ...this.inset }; this.place(); } this.flying = !jump; }
  /** Shows a stretch of ground inside the open part of the screen, with room for name plates around it. Never comes closer than `near`. */
  show(x0: number, y0: number, x1: number, y1: number, near = 0, jump = false): void {
    const f = this.freeTo(), side = Math.min(74, f.w * 0.22), up = Math.min(62, f.h * 0.24), d = Math.min(f.w, f.h * 1.05) * Math.max((x1 - x0) / (f.w - side * 2), ((y1 - y0) * 0.72) / (f.h - up * 2)); this.look((x0 + x1) / 2, (y0 + y1) / 2 + 0.3, Math.max(near, d), jump);
  }
  /** Moves the ground at once, as when a drag reaches the edge of the screen. */
  nudge(dx: number, dy: number): void { this.to = { x: this.at.x + dx, y: this.at.y + dy, d: this.at.d }; this.hold(); this.at.x = this.to.x; this.at.y = this.to.y; this.flying = false; this.place(); }
  glide(vx: number, vy: number): void { this.to.x += vx; this.to.y += vy; this.hold(); this.flying = true; }
  cover(i: Partial<View['inset']>): void { this.inset = { top: 0, right: 0, bottom: 0, left: 0, ...i }; }
  get resting(): boolean { return !this.flying; }

  // ---- One frame ----

  private lit(day: number): void {
    let i = 0; while (i < LIGHT.length - 2 && LIGHT[i + 1][0] <= day) i++; const a = LIGHT[i], b = LIGHT[i + 1], t = (day - a[0]) / (b[0] - a[0] || 1); this.sun.color.set(a[1]).lerp(c1.set(b[1]), t); this.sun.intensity = a[2] + (b[2] - a[2]) * t; this.sky.color.set(a[3]).lerp(c1.set(b[3]), t); this.sky.intensity = a[4] + (b[4] - a[4]) * t; this.sky.groundColor.set('#8a7a5a').lerp(c1.set('#2c3357'), U.uNight.value);
    U.uNight.value = 1 - smooth(0.13, 0.22, day) + smooth(0.77, 0.86, day); this.scene.environmentIntensity = 0.42 - U.uNight.value * 0.22;
    const night = day < 0.165 || day > 0.825, p = night ? 0.3 : Math.min(1, Math.max(0, (day - 0.165) / 0.66)), az = (0.82 - 1.64 * p) * 1.0, el = 0.46 + Math.sin(p * Math.PI) * 0.4; sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el) * 0.62).normalize(); if (night) sunDir.set(-0.5, 0.75, 0.32).normalize();
    (this.puffs.mat.uniforms.uSun.value as Color).copy(this.sun.color).multiplyScalar(0.55 + 0.16 * this.sun.intensity);
    // The shadow map covers what is on the screen and moves in whole texels, so edges stay still.
    const { x0, x1, y0, y1 } = this.box, r = Math.min(42, Math.max(6, Math.hypot(x1 - x0, y1 - y0) / 2 + 0.5)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, sc = this.sun.shadow.camera; if (Math.abs(sc.right - r) > r * 0.06) { sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.near = 1; sc.far = 120; sc.updateProjectionMatrix(); }
    const step = (sc.right * 2) / 2048; this.sun.target.position.set(Math.round(cx / step) * step, 0, Math.round(cy / step) * step); this.sun.position.copy(this.sun.target.position).addScaledVector(sunDir, 60);
  }
  frame(dt: number, alpha: number, running: boolean, speed: number): void {
    if (this.gone) return;
    this.clock += dt; U.uTime.value = this.clock; const k = 1 - Math.exp(-dt * 7), e = 1 - Math.exp(-dt * 11); let moved = false;
    for (const s of ['top', 'right', 'bottom', 'left'] as const) { const d = this.inset[s] - this.shown[s]; if (Math.abs(d) > 0.4) { this.shown[s] += this.still ? d : d * e; moved = true; } else if (d) { this.shown[s] = this.inset[s]; moved = true; } }
    if (this.flying) { const q = this.still ? 1 : k; this.at.x += (this.to.x - this.at.x) * q; this.at.y += (this.to.y - this.at.y) * q; this.at.d *= Math.pow(this.to.d / this.at.d, q); moved = true; if (Math.hypot(this.to.x - this.at.x, this.to.y - this.at.y) < 0.005 && Math.abs(this.to.d - this.at.d) < 0.005) this.flying = false; }
    if (moved) this.place();
    const g = this.game, B = this.box, part = g.seasonPart, now = g.season, ramp = (s: number) => (now === s ? smooth(0, 0.18, part) * (1 - smooth(0.9, 1, part) * 0.0) : now === (s + 1) % 4 && g.s.tick > 3000 ? 1 - smooth(0, 0.22, part) : 0); U.uSnow.value = ramp(3); U.uAutumn.value = ramp(2); U.uSpring.value = ramp(0);
    this.lit(g.day); this.ground.tick(dt); this.towns.tick(dt, running); this.trees.show(B.x0 - 1.2, B.y0 - 1, B.x1 + 1.2, B.y1 + 2.4);
    const inside = (x: number, y: number) => x > B.x0 - 3 && x < B.x1 + 3 && y > B.y0 - 3 && y < B.y1 + 4; this.glow.begin(); const night = U.uNight.value as number;
    const shine = (x: number, y: number, h: number, s: number, l = s) => { if (night > 0.02) this.glow.add(m.makeScale(l, 1, s).setPosition(x, h, y)); };
    this.trains.update(dt * speed, alpha, running, inside, (x, y, h, yaw) => { if (night > 0.02) this.glow.add(m.makeRotationY(yaw).multiply(m2.makeScale(1.9, 1, 1.0)).setPosition(x, h, y)); }, dt);
    this.life(running ? dt : 0, inside, shine); this.glow.end(); this.puffs.tick(running ? dt : dt * 0.25); this.bits.tick(dt); this.fest.tick(g, running ? dt : 0, inside, (x, y) => this.ground.height(x, y)); this.overlay.tick(dt, this.cell);
    this.gl.render(this.scene, this.cam);
  }
  /** Smoke from chimneys, people on platforms, lamps. */
  private life(dt: number, inside: (x: number, y: number) => boolean, shine: (x: number, y: number, h: number, s: number) => void): void {
    this.folk.begin(); this.smokeAt += dt; const puff = this.smokeAt > 0.5; if (puff) this.smokeAt = 0;
    for (const p of this.game.s.places) {
      const sp = this.game.specOf(p.id); if (!inside(sp.x, sp.y)) continue; const lay = this.towns.layoutOf(p.id); if (!lay) continue;
      if (puff) lay.smoke.forEach((s, i) => { if (Math.random() < (i < 2 ? 0.7 : 0.3)) this.puffs.puff(s[0], s[2], s[1], { size: 0.05, to: 0.32, life: 2.4, vy: 0.3, vx: 0.05, white: 0.8 }); });
      for (const l of lay.lamps) shine(l[0], l[1], l[2] - 0.2, 1.5);
      const y = lay.yard; if (!y) continue; const n = Math.min(16, Math.round(p.people / 2.2) + (p.tier ? 1 : 0));
      for (let i = 0; i < n; i++) { const a = ((i * 0.618) % 1) * 3 - 1.5, b = 0.36 + ((i * 0.37) % 1) * 0.28, bob = Math.abs(Math.sin(this.clock * (1.1 + (i % 5) * 0.23) + i * 2.1)) > 0.93 ? 0.02 : 0; m.makeRotationY(i * 1.7 + Math.sin(this.clock * 0.3 + i) * 0.6).scale(v.set(1.4, 1.4, 1.4)).setPosition(y.x + y.dx * a + y.nx * b, y.h + 0.13 + bob, y.y + y.dy * a + y.ny * b); this.folk.add(m, CLOTHES[(i * 3 + p.id) % CLOTHES.length]); }
    }
    this.folk.end();
    // Five geese on the Lark, always on their way somewhere.
    this.flock.begin(); this.geese.length = 0; const c = this.clock * 0.045;
    for (let i = 0; i < 5; i++) { const t = c + i * 0.16, p = river(t), q = river(t + 0.02), x = p[0] + Math.sin(i * 2.2) * 0.32, y = p[1] + Math.cos(i * 3.1) * 0.3; if (!this.game.open(Math.round(x), Math.round(y) + 1) && !this.game.open(Math.round(x), Math.round(y) - 1)) continue; this.geese.push({ x, y }); if (inside(x, y)) this.flock.add(m.makeRotationY(Math.atan2(-(q[1] - p[1]), q[0] - p[0])).scale(v.set(1.9, 1.9, 1.9)).setPosition(x, WATER_LEVEL + Math.sin(this.clock * 2 + i) * 0.008, y)); }
    this.flock.end();
  }
}
const WATER_LEVEL = -0.145;
/** A slow paddle up and down the middle of the river near Larkwater. */
const river = (t: number): [number, number] => { const a = Math.sin(t) * 0.5 + 0.5, P = [[47, 22], [43, 25], [39, 28], [34.5, 30], [30, 32]], i = Math.min(3, Math.floor(a * 4)), f = a * 4 - i; return [P[i][0] + (P[i + 1][0] - P[i][0]) * f, P[i][1] + (P[i + 1][1] - P[i][1]) * f]; };
const v = new Vector3(), c1 = new Color(), sunDir = new Vector3(), m = new Matrix4(), m2 = new Matrix4();
