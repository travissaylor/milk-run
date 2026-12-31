import { BufferAttribute, BufferGeometry, Color, Group, Mesh, type Material } from 'three';
import type { Game } from '../sim/game.ts';
import { TABLE, valleyZone, type LandKind } from '../sim/land.ts';
import { BRIDGE, STATION, TUNNEL } from '../sim/net.ts';
import { noise } from '../sim/rng.ts';
import { feltMaterial, sheetMaterial, waterMaterial, woodMaterial } from './materials.ts';

/** Ground is drawn in square pieces of this many cells, so a change only redraws what is near it. */
export const CHUNK = 14;
const FINE = 2, N = CHUNK * FINE, WATER = -0.13;

const PALETTE: Record<LandKind, { low: string; high: string; steep: string; shore: string }> = {
  valley: { low: '#6d9c3b', high: '#8fae52', steep: '#8d8263', shore: '#c9b684' }, snow: { low: '#6f8f63', high: '#8a9a84', steep: '#7d8088', shore: '#a8a99a' },
  coast: { low: '#84a851', high: '#a3b566', steep: '#b8a27a', shore: '#ead7a4' }, fen: { low: '#7b9150', high: '#9aa35e', steep: '#7a6a4c', shore: '#6b6244' },
  dry: { low: '#cfae68', high: '#d8a55c', steep: '#b9693f', shore: '#dcc48c' }, wood: { low: '#4f7f3c', high: '#6a9148', steep: '#6f6a4e', shore: '#a59a6c' },
  canyon: { low: '#b8894f', high: '#c99a5c', steep: '#a8573a', shore: '#caa572' }, lakes: { low: '#6aa04a', high: '#8db45c', steep: '#7f7d66', shore: '#d2c08e' },
  heath: { low: '#8a7f58', high: '#9d6f86', steep: '#7e7466', shore: '#b5a67c' }, terrace: { low: '#86b04a', high: '#a9bd55', steep: '#9a7c4e', shore: '#cbb986' },
};
const colors = new Map<string, Color>(); const C = (h: string): Color => { let c = colors.get(h); if (!c) colors.set(h, (c = new Color(h))); return c; };
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Everything flat: felt hills, water, dust sheets and the table they stand on. */
export class Ground {
  group = new Group(); private felt = feltMaterial(); private water = waterMaterial(); private wood = woodMaterial(0xa06a3c, 1.1); private ply = woodMaterial(0xc79a66, 2.2);
  private chunks = new Map<string, { land: Mesh; water: Mesh | null; sheet: Mesh | null }>();
  private sheets: { mesh: Mesh; mat: ReturnType<typeof sheetMaterial>; age: number; zone: number }[] = [];
  private sheetMat = new Map<number, ReturnType<typeof sheetMaterial>>(); private frame = new Group();
  /** Track height near a point: weight and level, by fine lattice key. */
  private bed = new Map<number, [number, number]>();
  dirty = new Set<string>();
  constructor(private game: Game) { this.group.add(this.frame); }

  dispose(): void { this.group.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose(); }); for (const m of [this.felt, this.water, this.wood, this.ply, ...this.sheetMat.values()]) (m as Material).dispose(); }

  private fk(i: number, j: number): number { return (j + 8000) * 20000 + i + 8000; }
  /** Works out where the ground is cut or raised to carry track and stations, and which pieces that touches. */
  setTrack(): void {
    const old = this.bed; this.bed = new Map(); const { net, land } = this.game;
    const mark = (x: number, y: number, h: number, r: number) => {
      const R = r + 1.05; for (let j = Math.ceil((y - R) * FINE); j <= (y + R) * FINE; j++) for (let i = Math.ceil((x - R) * FINE); i <= (x + R) * FINE; i++) {
        const w = 1 - smooth(r, R, Math.hypot(i / FINE - x, j / FINE - y)); if (w <= 0) continue; const k = this.fk(i, j), o = this.bed.get(k); if (!o || w > o[0] + 0.02 || w > o[0] - 0.02 && h < o[1]) this.bed.set(k, [Math.max(w, o?.[0] ?? 0), h]);
      }
    };
    for (const s of net.segs.values()) for (let i = 0; i <= s.kinds.length; i++) {
      const before = s.kinds[i - 1], after = s.kinds[i], solid = (k: number | undefined) => k !== undefined && k !== BRIDGE && k !== TUNNEL;
      if (!solid(before) && !solid(after)) continue;
      const x = s.pts[i * 2], y = s.pts[i * 2 + 1]; if (s.kinds[i] === 3 && s.kinds[i - 1] === 3) continue;
      mark(x, y, s.hs[i] - 0.05, s.type === STATION ? 1.35 : s.double || s.type === 1 ? 0.62 : 0.42);
      if (i < s.kinds.length && solid(after) && after !== 3) mark((x + s.pts[i * 2 + 2]) / 2, (y + s.pts[i * 2 + 3]) / 2, (s.hs[i] + s.hs[i + 1]) / 2 - 0.05, s.type === STATION ? 1.35 : s.double ? 0.62 : 0.42);
    }
    const touch = (k: number) => { const i = (k % 20000) - 8000, j = Math.floor(k / 20000) - 8000; for (const di of [-1, 1]) for (const dj of [-1, 1]) this.dirty.add(`${Math.floor((i / FINE + di * 0.6) / CHUNK)},${Math.floor((j / FINE + dj * 0.6) / CHUNK)}`); };
    for (const [k, v] of this.bed) { const o = old.get(k); if (!o || Math.abs(o[0] - v[0]) > 1e-3 || Math.abs(o[1] - v[1]) > 1e-3) touch(k); }
    for (const k of old.keys()) if (!this.bed.has(k)) touch(k);
    void land;
  }
  /** Height of the drawn ground, track beds included. */
  height(x: number, y: number): number {
    const u = x * FINE, v = y * FINE, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    return (this.fine(i, j) * (1 - a) + this.fine(i + 1, j) * a) * (1 - b) + (this.fine(i, j + 1) * (1 - a) + this.fine(i + 1, j + 1) * a) * b;
  }
  private raw(i: number, j: number): number {
    const x = i / FINE, y = j / FINE, xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, { land } = this.game;
    if (!u && !v) return land.h(xi, yi);
    // Rounded hills: a cubic through the lattice instead of straight lines.
    const c = (p: number, q: number, r: number, s: number, t: number) => (t ? q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p))) : q), row = (yy: number) => (u ? c(land.h(xi - 1, yy), land.h(xi, yy), land.h(xi + 1, yy), land.h(xi + 2, yy), u) : land.h(xi, yy));
    return v ? c(row(yi - 1), row(yi), row(yi + 1), row(yi + 2), v) : row(yi);
  }
  private fine(i: number, j: number): number { const h = this.raw(i, j), b = this.bed.get(this.fk(i, j)); return b ? h + (b[1] - h) * b[0] : h; }

  /** Builds or rebuilds whatever has changed. `all` starts from nothing. Returns how many pieces were made. */
  update(limit = 99): number {
    const { land } = this.game; let made = 0;
    for (const t of land.tables) for (let j = 0; j < TABLE / CHUNK; j++) for (let i = 0; i < TABLE / CHUNK; i++) { const k = `${(t.tx * TABLE) / CHUNK + i},${(t.ty * TABLE) / CHUNK + j}`; if (!this.chunks.has(k)) this.dirty.add(k); }
    for (const k of [...this.dirty]) {
      if (made >= limit) break; this.dirty.delete(k); const [cx, cy] = k.split(',').map(Number);
      if (!land.has(cx * CHUNK, cy * CHUNK)) continue; this.piece(k, cx, cy); made++;
    }
    return made;
  }
  private piece(k: string, cx: number, cy: number): void {
    const old = this.chunks.get(k); for (const m of [old?.land, old?.water, old?.sheet]) if (m) { this.group.remove(m); m.geometry.dispose(); }
    this.sheets = this.sheets.filter((s) => s.mesh !== old?.sheet);
    const { land, net } = this.game, x0 = cx * CHUNK * FINE, y0 = cy * CHUNK * FINE, table = land.table(cx * CHUNK, cy * CHUNK)!, pal = PALETTE[table.kind], W = N + 1;
    const hs = new Float32Array((W + 2) * (W + 2)); for (let j = -1; j <= W; j++) for (let i = -1; i <= W; i++) hs[(j + 1) * (W + 2) + i + 1] = this.fine(x0 + i, y0 + j);
    const H = (i: number, j: number) => hs[(j + 1) * (W + 2) + i + 1], pos = new Float32Array(W * W * 3), nor = new Float32Array(W * W * 3), col = new Float32Array(W * W * 3), kind = new Float32Array(W * W * 2), shore = new Float32Array(W * W), c = new Color(); let wet = false;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const n = j * W + i, x = (x0 + i) / FINE, y = (y0 + j) / FINE, h = H(i, j), gx = (H(i + 1, j) - H(i - 1, j)) * FINE * 0.5, gy = (H(i, j + 1) - H(i, j - 1)) * FINE * 0.5, l = Math.hypot(gx, 1, gy);
      pos.set([x, h, y], n * 3); nor.set([-gx / l, 1 / l, -gy / l], n * 3); if (h < 0.05) wet = true;
      const steep = Math.hypot(gx, gy), wob = noise(x * 0.5, y * 0.5, 41), bed = this.bed.get(this.fk(x0 + i, y0 + j));
      c.copy(C(pal.low)).lerp(C(pal.high), smooth(0.4, 2.6, h + (wob - 0.5) * 0.8)); c.multiplyScalar(0.92 + noise(x * 0.13, y * 0.13, 42) * 0.2);
      const rock = smooth(0.42, 0.8, steep + (wob - 0.5) * 0.25), sand = 1 - smooth(0.02, 0.26, h + (wob - 0.5) * 0.12);
      c.lerp(C(pal.steep), rock * 0.85); c.lerp(C(pal.shore), sand); let grass = 1 - Math.max(rock, sand);
      if (table.kind === 'dry' || table.kind === 'canyon') grass *= 0.15;
      if (bed) { const e = smooth(0.35, 0.95, bed[0]); c.lerp(C('#9a8a68'), e * 0.55); grass *= 1 - e; }
      const wood = land.tree(Math.round(x), Math.round(y)); c.multiplyScalar(1 - wood * 0.18);
      col.set([c.r, c.g, c.b], n * 3); kind.set([grass, sand], n * 2); shore[n] = 1 - smooth(-0.42, WATER + 0.02, h);
      shore[n] = 1 - shore[n];
    }
    // Town ground: trodden earth and cobbles around every open place, wider as it grows.
    for (const p of this.game.s.places) {
      const sp = this.game.specOf(p.id), R = 2.1 + this.game.built(p) * 0.9; if (Math.abs(sp.x - (cx + 0.5) * CHUNK) > CHUNK / 2 + R || Math.abs(sp.y - (cy + 0.5) * CHUNK) > CHUNK / 2 + R) continue;
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const x = (x0 + i) / FINE, y = (y0 + j) / FINE, d = Math.hypot(x - sp.x, y - sp.y) + (noise(x * 0.9, y * 0.9, 43) - 0.5) * 1.5, w = (1 - smooth(R * 0.45, R, d)) * 0.8; if (w <= 0) continue; const n = j * W + i; c.fromArray(col, n * 3).lerp(C(p.tier >= 2 ? '#a99f90' : '#b39a6c'), w); col.set([c.r, c.g, c.b], n * 3); kind[n * 2] *= 1 - w; }
    }
    void net;
    const index: number[] = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * W + i, b = a + 1, d = a + W, e = d + 1; if (Math.abs(H(i, j) - H(i + 1, j + 1)) < Math.abs(H(i + 1, j) - H(i, j + 1))) index.push(a, d, e, a, e, b); else index.push(a, d, b, b, d, e); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setAttribute('color', new BufferAttribute(col, 3)); g.setAttribute('kind', new BufferAttribute(kind, 2)); g.setIndex(index);
    const mesh = new Mesh(g, this.felt); mesh.receiveShadow = true; mesh.castShadow = true; mesh.name = 'land'; this.group.add(mesh);
    let water: Mesh | null = null;
    if (wet) {
      const p2 = pos.slice(); for (let n = 0; n < W * W; n++) p2[n * 3 + 1] = WATER; const w = new BufferGeometry(); w.setAttribute('position', new BufferAttribute(p2, 3)); const up = new Float32Array(W * W * 3); for (let n = 0; n < W * W; n++) up[n * 3 + 1] = 1; w.setAttribute('normal', new BufferAttribute(up, 3)); w.setAttribute('shore', new BufferAttribute(shore, 1));
      w.setIndex(index.filter((_, q) => { const t = q - (q % 3); return Math.min(pos[index[t] * 3 + 1], pos[index[t + 1] * 3 + 1], pos[index[t + 2] * 3 + 1]) < WATER + 0.02; }));
      water = new Mesh(w, this.water); water.receiveShadow = true; this.group.add(water);
    }
    this.chunks.set(k, { land: mesh, water, sheet: table.kind === 'valley' ? this.sheetPiece(x0, y0, H, index) : null });
  }
  private sheetPiece(x0: number, y0: number, H: (i: number, j: number) => number, index: number[]): Mesh | null {
    const stage = this.game.s.stage, W = N + 1, zones = new Set<number>();
    for (let j = 0; j < W; j += 2) for (let i = 0; i < W; i += 2) { const z = valleyZone((x0 + i) / FINE, (y0 + j) / FINE); if (z > stage) zones.add(z); }
    if (!zones.size) return null;
    // Softened distance into the covered land, worked out by sampling around each point.
    const pos = new Float32Array(W * W * 3), hem = new Float32Array(W * W), low = Math.min(...zones);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = (x0 + i) / FINE, y = (y0 + j) / FINE, n = j * W + i; let inn = 0, all = 0, top = H(i, j);
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { all++; if (valleyZone(x + a * 0.42, y + b * 0.42) > stage) inn++; }
      for (let b = -2; b <= 2; b += 2) for (let a = -2; a <= 2; a += 2) top = Math.max(top, this.raw(x0 + i + a, y0 + j + b) - 0.05);
      const m = inn / all, fold = (noise(x * 0.34 + y * 0.12, y * 0.2, 91) - 0.5) * 0.5 + Math.abs(noise(x * 0.8 + y * 0.35, y * 0.3 - x * 0.1, 92) - 0.5) * 0.5;
      hem[n] = m; pos.set([x, Math.max(0.05, H(i, j) * (1 - m) + top * m) + 0.06 + smooth(0.1, 0.9, m) * (0.42 + fold), y], n * 3);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('hem', new BufferAttribute(hem, 1)); g.setIndex(index); g.computeVertexNormals();
    let mat = this.sheetMat.get(low); if (!mat) this.sheetMat.set(low, (mat = sheetMaterial()));
    const mesh = new Mesh(g, mat); mesh.receiveShadow = true; mesh.castShadow = false; mesh.renderOrder = 2; this.group.add(mesh); this.sheets.push({ mesh, mat, age: -1, zone: low }); return mesh;
  }

  /** Lifts the sheets off a stage that has just opened. The land under it is redrawn at once, and the old cloth flies away. */
  private flying: { mesh: Mesh; mat: ReturnType<typeof sheetMaterial>; t: number }[] = [];
  lift(): void {
    const mat = sheetMaterial();
    for (const s of this.sheets) { const m = new Mesh(s.mesh.geometry.clone(), mat); m.renderOrder = 3; this.flying.push({ mesh: m, mat, t: 0 }); this.group.add(m); }
    for (const [k, c] of this.chunks) if (c.sheet) this.dirty.add(k);
  }
  tick(dt: number): void {
    for (const f of this.flying) { f.t += dt * 0.55; if (f.mat.userData.lift) f.mat.userData.lift.value = Math.max(0, f.t - 0.12); if (f.t > 1.15) { this.group.remove(f.mesh); f.mesh.geometry.dispose(); } }
    this.flying = this.flying.filter((f) => f.t <= 1.15);
  }

  /** The table edge: layers of ply under the felt and a polished rail around it. Neighbouring tables get a brass strip instead. */
  edges(rail: (x0: number, z0: number, x1: number, z1: number) => void): void {
    for (const m of [...this.frame.children]) { this.frame.remove(m); (m as Mesh).geometry.dispose(); }
    const { land } = this.game, has = (tx: number, ty: number) => land.tables.some((t) => t.tx === tx && t.ty === ty);
    for (const t of land.tables) {
      const x0 = t.tx * TABLE, y0 = t.ty * TABLE, x1 = x0 + TABLE, y1 = y0 + TABLE;
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
        const ax = dx > 0 ? x1 : x0, ay = dy > 0 ? y1 : y0, bx = dx < 0 ? x0 : x1, by = dy < 0 ? y0 : y1;
        if (has(t.tx + dx, t.ty + dy)) { continue; }
        const n = TABLE * FINE, pos: number[] = [], nor: number[] = [], index: number[] = [];
        for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n; pos.push(x, Math.max(this.fine(Math.round(x * FINE), Math.round(y * FINE)), WATER), y, x, -1.3, y); nor.push(dx, 0, dy, dx, 0, dy); if (i) { const a = (i - 1) * 2; index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3, a, a + 2, a + 1, a + 2, a + 3, a + 1); } }
        const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setIndex(index); const m = new Mesh(g, this.ply); m.receiveShadow = true; this.frame.add(m);
        rail(ax, ay, bx, by);
      }
    }
  }
  get woodwork(): Material { return this.wood; }
}
