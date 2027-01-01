import { type BufferGeometry, Color, Group, Mesh, type Material } from 'three';
import type { Game, Place } from '../sim/game.ts';
import { DX, DY } from '../sim/grid.ts';
import { hash2 } from '../sim/rng.ts';
import { projectOf, projectParts } from '../sim/journey.ts';
import { STAGES } from '../sim/stages.ts';
import { CIVIC, HOMES, SITE, STATION, WORKS } from './buildings.ts';
import { roadOffset } from './curve.ts';
import { BIG, DECO } from './deco.ts';
import { fields, plots } from './fields.ts';
import { kit } from './kit.ts';
import { mesh, once, raw, shade } from './mesh.ts';
import { thing } from './things.ts';

/** One toy put down somewhere: which, where, how it is turned and painted. */
export interface Item { g: BufferGeometry; x: number; y: number; h: number; yaw: number; s: number; tint: string; id: string }
const WORK = 1.42, HOUSE = 1.34;
const WALLS = ['#f3e8d0', '#efd9b4', '#e8c9a8', '#dfe6e4', '#d5e0cc', '#f0cfc0', '#e9e2c4', '#cfdde6'], DOORS = ['#f3e8d0', '#efd9b4', '#d9a98c', '#c9d6d8'];

/** Puts many small models into one mesh, so a whole town costs one draw. */
export function merge(items: Item[]): BufferGeometry {
  let n = 0, w = 0; for (const i of items) { n += i.g.getAttribute('position').count; w += i.g.getIndex()!.count; }
  const pos = new Float32Array(n * 3), dir = new Int8Array(n * 4), tone = new Uint8Array(n * 8), index = n < 65536 ? new Uint16Array(w) : new Uint32Array(w), t = new Color(); let at = 0, to = 0;
  for (const i of items) {
    const r = raw(i.g), c = r.pos.length / 3, cos = Math.cos(i.yaw), sin = Math.sin(i.yaw), C = cos * i.s, S = sin * i.s; t.set(i.tint); tone.set(r.tone, at * 8);
    for (let k = 0; k < c; k++) {
      const a = (at + k) * 3, x = r.pos[k * 3], z = r.pos[k * 3 + 2], d = (at + k) * 4, u = r.dir[k * 4], v = r.dir[k * 4 + 2], o = (at + k) * 8, paint = tone[o + 7];
      pos[a] = x * C + z * S + i.x; pos[a + 1] = r.pos[k * 3 + 1] * i.s + i.h; pos[a + 2] = z * C - x * S + i.y; dir[d] = Math.round(u * cos + v * sin); dir[d + 1] = r.dir[k * 4 + 1]; dir[d + 2] = Math.round(v * cos - u * sin);
      // Foliage keeps its share of paint for the seasons. Everything else takes the owner's color here.
      if (!paint || tone[o + 4] > SOFT) continue; const f = paint / 255, [red, green, blue] = [0, 1, 2].map((q) => (tone[o + q] / 255) ** 2), l = 0.35 + 0.65 * Math.max(red, green, blue);
      tone[o] = shade(red + (t.r * l - red) * f); tone[o + 1] = shade(green + (t.g * l - green) * f); tone[o + 2] = shade(blue + (t.b * l - blue) * f); tone[o + 7] = 0;
    }
    for (let k = 0; k < r.index.length; k++) index[to + k] = r.index[k] + at; to += r.index.length; at += c;
  }
  return mesh({ pos, dir, tone, index });
}
/** Rougher than this is sponge or wool. */
const SOFT = 0.9 * 255;

export interface Layout { items: Item[]; smoke: [number, number, number][]; lamps: [number, number, number][]; spin: { g: BufferGeometry; x: number; y: number; h: number; yaw: number; speed: number } | null; yard: { x: number; y: number; dx: number; dy: number; nx: number; ny: number; h: number } | null }

const decoMade = new Map<string, BufferGeometry>();
export const deco = (id: string): BufferGeometry => { let g = decoMade.get(id); if (!g) decoMade.set(id, (g = kit(DECO[id] ?? DECO.cairn))); return g; };
const ROOM: Record<string, number> = { clock: 0.5, townhall: 1.02, playhouse: 0.76 };
/** The great works a place will have one day. Their ground is kept free from the start. */
const works = (game: Game, id: number): string[] => (id < 100 ? STAGES.filter((s) => s.project.place === id).map((s) => s.project.deco) : id % 100 === 0 ? [game.s.regions[id / 100 - 1]?.project.deco].filter(Boolean) : []);
const fair = (game: Game, id: number): boolean => game.s.haps.some((h) => h.on && h.place === id && h.id !== 'stars');
/** How far the big project has come, in steps, so that the town is only rebuilt now and then. */
function parts(game: Game): { list: { good: string; f: number }[]; all: number } { const p = projectOf(game); if (!p) return { list: [], all: 0 }; const list = projectParts(game, p).map((v) => ({ good: v.good, f: Math.floor((v.have / v.need) * 4) / 4 })); return { list, all: Math.floor((projectParts(game, p).reduce((a, v) => a + v.have / v.need, 0) / list.length) * 12) / 12 }; }
/** Decides where everything in a place stands. The same place always gives the same answer, and growing only adds to it. */
export function layout(game: Game, p: Place, ground: (x: number, y: number) => number): Layout {
  const sp = game.specOf(p.id), spot = game.spot(p.id), out: Item[] = [], taken: [number, number, number][] = [], axis = game.net.axis(p.id), d = axis < 0 ? 0 : axis, ux = DX[d] / Math.hypot(DX[d], DY[d]), uy = DY[d] / Math.hypot(DX[d], DY[d]), seg = game.net.segs.get(game.net.station.get(p.id) ?? -1);
  const rnd = (i: number) => hash2(p.id * 31 + i, i * 7 + 3, 55), platforms = game.platforms(p.id), side = seg ? Math.sign(roadOffset(seg, 0)) : -1, nx = -uy * side, ny = ux * side, long = Math.hypot(DX[d], DY[d]);
  const smoke: Layout['smoke'] = [], lamps: Layout['lamps'] = []; let spin: Layout['spin'] = null;
  // n points away from the first platform's road, u runs along the station.
  const local = (a: number, b: number): [number, number] => [spot.x + ux * a + nx * b, spot.y + uy * a + ny * b], yawAlong = Math.atan2(-uy, ux) + (ny > 0.01 ? Math.PI : 0), tier = p.tier, built = game.built(p);
  const put = (g: BufferGeometry, x: number, y: number, yaw: number, tint = '#ffffff', s = 1, id = '') => out.push({ g, x, y, h: ground(x, y) - 0.01, yaw, s, tint, id });
  const wide = platforms > 3 ? 2.2 : platforms > 1 ? 1.35 : 0.65, back = platforms > 2 ? 1.62 : 1.18;
  if (seg) {
    const building = tier >= 3 ? STATION.grand : tier === 2 ? STATION.big : tier === 1 ? STATION.small : STATION.halt, [bx, by] = local(0, back + (tier >= 3 ? 0.12 : 0)); put(building, bx, by, yawAlong, tier === 2 ? '#d79c74' : '#efe2c6', 1, 'station');
    for (const e of [-1, 1]) { const [lx, ly] = local(e * 1.1, 0.72); put(CIVIC.lamp, lx, ly, 0, '#ffffff', 1.1); lamps.push([lx, ly, spot.h + 0.32]); }
    if (tier >= 1) { const [sx, sy] = local(-1.95 * long, back + 0.12); put(p.ups.box ? STATION.tower : STATION.signal, sx, sy, yawAlong); }
    if (platforms > 2 || tier >= 3) { const [cx, cy] = local(tier >= 3 ? -1.05 : 0, 0.72); put(STATION.canopy, cx, cy, yawAlong, '#2f6b4d', tier >= 3 && platforms <= 2 ? 0.72 : 0.95); }
    if (platforms > 1) { const [cx, cy] = local(0, -0.6); put(STATION.canopy, cx, cy, yawAlong, '#2f6b4d', 0.8); }
    if (p.ups.garden) for (const a of [-1.4, -0.72, 0.72]) { const [x, y] = local(a, 0.88); put(STATION.tub, x, y, yawAlong, '#ffffff', 1.05); }
    if (p.ups.well) { const [x, y] = local(-1.8 * long, 0.78); put(STATION.tank, x, y, yawAlong); }
    if (p.ups.crane) { const [x, y] = local(1.45, 0.74); put(STATION.crane, x, y, yawAlong + 0.5, '#ffffff', 1.25); } if ((p.ups.crane ?? 0) > 1) { const [x, y] = local(-0.5, 0.74); put(STATION.crane, x, y, yawAlong - 0.4, '#ffffff', 1.25); }
    if (p.ups.shed) { const [x, y] = local(1.75 * long, back + 0.3); put(STATION.depot, x, y, yawAlong); taken.push([x, y, 0.6]); }
    if (p.ups.cool) { const [x, y] = local(-1.35 * long, back + 0.72); put(STATION.icehouse, x, y, yawAlong); taken.push([x, y, 0.4]); }
    if (p.ups.table) { const [x, y] = local(2.1 * long, -wide - 0.75); put(STATION.turntable, x, y, yawAlong + 0.7); taken.push([x, y, 0.65]); }
  }
  if (!seg) { put(STATION.halt, spot.x, spot.y - 0.1, 0, '#efe2c6', 1.25, 'station'); put(CIVIC.lamp, spot.x + 0.75, spot.y + 0.1, 0, '#ffffff', 1.1); lamps.push([spot.x + 0.75, spot.y + 0.1, spot.h + 0.32]); }
  const clearOf = (x: number, y: number, r: number): boolean => {
    const rx = x - spot.x, ry = y - spot.y, a = Math.abs(rx * ux + ry * uy), b = rx * nx + ry * ny; if (a < 2.5 * long + r && b < back + 0.42 + r && b > -wide - r) return false;
    if (game.land.h(Math.round(x), Math.round(y)) < 0.06 || !game.open(Math.round(x), Math.round(y))) return false;
    for (const [qx, qy, qr] of taken) if (Math.hypot(qx - x, qy - y) < qr + r) return false;
    for (let j = Math.floor(y - r - 0.6); j <= y + r + 0.6; j++) for (let i = Math.floor(x - r - 0.6); i <= x + r + 0.6; i++) { const u = game.net.uses(i, j); if (u && Math.hypot(i - x, j - y) < r + 0.42 && u.some((v) => game.net.kindAt(game.net.segs.get(v.seg)!, v.i) !== 2)) return false; }
    return true;
  };
  // The works come first, on the best free side.
  const w = WORKS[sp.look]; let best: [number, number] | null = null, bs = -1e9;
  for (let i = 0; i < 48; i++) { const a = (i / 24) * Math.PI * 2, r = i < 24 ? 2.35 : 3.1, x = spot.x + Math.cos(a) * r * 1.12, y = spot.y + Math.sin(a) * r, score = -(i < 24 ? 0 : 0.8) - Math.abs(Math.sin(a) + 0.75) * 0.5 + (Math.cos(a) > 0 ? 0.12 : 0); if (score > bs && clearOf(x, y, 0.86)) { bs = score; best = [x, y]; } }
  if (best) { const [x, y] = best, h = ground(x, y); put(w.still, x, y, 0, '#f3ead8', WORK, 'works'); taken.push([x, y, 1.02]); for (const q of w.smoke ?? []) smoke.push([x + q[0] * WORK, y + q[2] * WORK, h + q[1] * WORK]); if (w.spin) spin = { g: w.spin.g, x: x + w.spin.at[0] * WORK, y: y + w.spin.at[2] * WORK, h: h + w.spin.at[1] * WORK, yaw: 0, speed: w.spin.speed }; }
  const have = game.s.deco.filter((q) => q[1] === p.id).map((q) => q[0]), plan = projectOf(game), site = plan?.place === p.id && tier + game.s.done.length > 0 ? plan.deco : '';
  for (const id of works(game, p.id)) {
    const rad = ROOM[id] ?? 0.66; let at: [number, number] | null = null, top = -1e9;
    for (let i = 0; i < 72; i++) { const a = (i / 24) * Math.PI * 2 + 0.13, r = 2.25 + Math.floor(i / 24) * 0.62, x = spot.x + Math.cos(a) * r * 1.12, y = spot.y + Math.sin(a) * r, score = -Math.floor(i / 24) * 0.7 + Math.sin(a) * 0.45 - Math.abs(Math.cos(a)) * 0.15; if (score > top && clearOf(x, y, rad)) { top = score; at = [x, y]; } }
    if (!at) continue; taken.push([at[0], at[1], rad]); if (have.includes(id)) put(deco(id), at[0], at[1], 0, '#ffffff', 1.12, `d:${id}`); else if (id === site) {
      // What has been delivered lies ready at the front, and the building comes up out of the ground as the loads arrive.
      const k = rad / 0.62, got = parts(game); put(SITE, at[0], at[1], 0, '#ffffff', k, 'site'); got.list.forEach((q, i) => { if (q.f > 0) put(thing(q.good), at![0] + (-0.36 + (0.72 / Math.max(1, got.list.length - 1)) * i) * k, at![1] + 0.56 * k, i, '#ffffff', 0.2 + q.f * 0.13); });
      if (got.all > 0) { const g = deco(id); if (!g.boundingBox) g.computeBoundingBox(); put(g, at[0], at[1] - 0.02, 0, '#ffffff', 1.06); out[out.length - 1].h -= (1 - 0.08 - got.all * 0.86) * g.boundingBox!.max.y * 1.06; }
    }
  }
  const homes = Math.round([4, 8, 15, 24][tier] + (built - tier) * [4, 6, 8, 0][tier] + (tier >= 3 ? 8 : 0)), civic: string[] = [...(tier >= 1 ? ['church', 'well'] : []), ...(tier >= 2 ? ['market', 'market'] : []), ...(tier >= 3 ? ['hall', 'fountain'] : [])];
  let made = 0; const reach = 3.2 + tier * 1.05;
  for (let i = 0; i < 420 && (made < homes || civic.length); i++) {
    const a = i * 2.39996 + rnd(1) * 6, r = 1.55 + Math.sqrt((i + 2) / 150) * 3.4 + rnd(i + 900) * 0.35; if (r > reach + 1.4) continue;
    const x = spot.x + Math.cos(a) * r * 1.1, y = spot.y + Math.sin(a) * r, c = civic[0], rad = c ? (c === 'hall' ? 0.66 : c === 'church' ? 0.58 : 0.4) : 0.4; if (!clearOf(x, y, rad)) continue;
    if (c && i > 2) { civic.shift(); put(CIVIC[c], x, y, (rnd(i) - 0.5) * 0.3, c === 'market' ? ['#c9483c', '#3f7fb5'][civic.length % 2] : '#e8dcc0', 1.28, `${c}${civic.length}`); taken.push([x, y, rad]); continue; }
    if (made >= homes) continue;
    const near = 1 - Math.min(1, (r - 1.7) / 3), kind = tier >= 3 && near > rnd(i + 5) * 0.9 ? 6 + (i % 2) : tier >= 2 && near > rnd(i + 5) * 0.75 ? 3 + (i % 3) : tier >= 1 && rnd(i + 6) < 0.3 ? 3 + (i % 3) : i % 3;
    put(HOMES[kind], x, y, (rnd(i + 20) - 0.5) * 0.7, (kind > 5 ? DOORS : WALLS)[Math.floor(rnd(i + 40) * (kind > 5 ? DOORS : WALLS).length)], HOUSE * (0.95 + rnd(i + 60) * 0.14), `h${made}`); taken.push([x, y, rad]); made++;
    if (tier >= 1 && made % 4 === 0) { const lx = x + 0.44, ly = y + 0.38; put(CIVIC.lamp, lx, ly, 0); lamps.push([lx, ly, ground(lx, ly) + 0.28]); }
    if (rnd(i + 70) < 0.35 && smoke.length < 6) smoke.push([x + 0.12, y, ground(x, y) + (kind > 5 ? 1.05 : kind > 2 ? 0.75 : 0.52)]);
  }
  // Buildings the player paid for stand as near to the station as there is room.
  for (const [k, rad] of [['inn', 0.46], ['post', 0.44], ['works', 0.56], ['arcade', 0.6], ['hotel', 0.52]] as const) { if (!seg || !p.ups[k]) continue; for (let i = 0; i < 200; i++) { const a = i * 2.39996 + k.length, r = 1.7 + i * 0.022, x = spot.x + Math.cos(a) * r * 1.1, y = spot.y + Math.sin(a) * r; if (!clearOf(x, y, rad * (i > 120 ? 0.8 : 1))) continue; taken.push([x, y, rad]); put(STATION[k === 'post' ? 'postoffice' : k === 'works' ? 'workshop' : k], x, y, 0, '#ffffff', 1.2, `u:${k}`); break; } }
  // Presents from friends go wherever there is still a gap, close to the station if they can.
  for (const id of have) { if (BIG.has(id)) continue; const rad = id === 'tent' ? 0.5 : 0.24; for (let i = 0; i < 160; i++) { const a = i * 2.39996 + rnd(7), r = 1.5 + i * 0.024, x = spot.x + Math.cos(a) * r * 1.1, y = spot.y + Math.sin(a) * r; if (!clearOf(x, y, rad)) continue; taken.push([x, y, rad]); put(deco(id), x, y, 0, '#ffffff', 1.15, `d:${id}`); break; } }
  // Tents for the days when there is something on.
  if (fair(game, p.id)) { let n = 0; for (let i = 0; i < 260 && n < 5; i++) { const a = i * 2.39996 + 1, r = 1.6 + i * 0.016, x = spot.x + Math.cos(a) * r * 1.1, y = spot.y + Math.sin(a) * r; if (!clearOf(x, y, n ? 0.26 : 0.4)) continue; taken.push([x, y, n ? 0.26 : 0.4]); put(deco('tent'), x, y, i, ['#ffffff', '#ffffff'][n % 2], n ? 0.62 : 1.05, `t:${n}`); n++; } }
  const land = fields(game, p, ground); if (land) out.push({ g: land, x: 0, y: 0, h: 0, yaw: 0, s: 1, tint: '#ffffff', id: '' });
  return { items: out, smoke, lamps, spin, yard: seg ? { x: spot.x, y: spot.y, dx: ux, dy: uy, nx, ny, h: spot.h } : null };
}

/** All the places on the map. */
export class Towns {
  group = new Group(); private made = new Map<number, { key: string; mesh: Mesh; lay: Layout; pops: { mesh: Mesh; t: number }[]; spin: Mesh | null; ids: Set<string> }>();
  constructor(private game: Game, private mat: Material, private ground: (x: number, y: number) => number) {}
  layoutOf(id: number): Layout | undefined { return this.made.get(id)?.lay; }
  get all(): IterableIterator<{ lay: Layout }> { return this.made.values(); }
  dispose(): void { for (const m of this.made.values()) { m.mesh.geometry.dispose(); } }
  /** Rebuilds the places whose looks have changed. New buildings pop up one after the other. */
  update(first = false): boolean {
    let any = false; const farm = plots(this.game).all, plan = projectOf(this.game);
    for (const p of this.game.s.places) {
      const built = this.game.built(p), sp = this.game.specOf(p.id), near: number[] = []; for (const s of this.game.net.segs.values()) if (Math.hypot(s.pts[0] - sp.x, s.pts[1] - sp.y) < 10 || Math.hypot(s.pts[s.pts.length - 2] - sp.x, s.pts[s.pts.length - 1] - sp.y) < 10 || this.passes(s.pts, sp.x, sp.y)) near.push(s.id);
      const key = `${p.tier}:${Math.floor((built - p.tier) * 6)}:${this.game.net.axis(p.id)}:${this.game.platforms(p.id)}:${JSON.stringify(p.ups)}:${near}:${this.game.s.stage}:${farm.get(p.id)?.map((q) => q.i)}:${this.game.s.deco.filter((q) => q[1] === p.id).map((q) => q[0])}${plan?.place === p.id ? JSON.stringify(parts(this.game)) : ''}:${fair(this.game, p.id)}`, old = this.made.get(p.id);
      if (old?.key === key) continue; any = true;
      const lay = layout(this.game, p, this.ground), ids = new Set(lay.items.map((i) => (i.id ? `${i.id}@${i.x.toFixed(1)},${i.y.toFixed(1)}` : '')).filter(Boolean)), fresh = first || !old ? [] : lay.items.filter((i) => i.id && !old.ids.has(`${i.id}@${i.x.toFixed(1)},${i.y.toFixed(1)}`));
      if (old) { this.group.remove(old.mesh); old.mesh.geometry.dispose(); for (const q of old.pops) { this.group.remove(q.mesh); q.mesh.geometry.dispose(); } if (old.spin) this.group.remove(old.spin); }
      const all = new Mesh(once(merge(lay.items.filter((i) => !fresh.includes(i)))), this.mat); all.castShadow = all.receiveShadow = true; this.group.add(all);
      const pops = fresh.map((i, n) => { const m = new Mesh(merge([{ ...i, x: 0, y: 0, h: 0 }]), this.mat); m.position.set(i.x, i.h, i.y); m.scale.setScalar(0.001); m.castShadow = m.receiveShadow = true; this.group.add(m); return { mesh: m, t: -n * 0.11 }; });
      let spin: Mesh | null = null; if (lay.spin) { spin = new Mesh(lay.spin.g, this.mat); spin.position.set(lay.spin.x, lay.spin.h, lay.spin.y); spin.scale.setScalar(WORK); spin.castShadow = true; this.group.add(spin); }
      this.made.set(p.id, { key, mesh: all, lay, pops, spin, ids });
    }
    return any;
  }
  private passes(pts: number[], x: number, y: number): boolean { for (let i = 0; i < pts.length; i += 2) if (Math.abs(pts[i] - x) < 10 && Math.abs(pts[i + 1] - y) < 10) return true; return false; }
  tick(dt: number, moving: boolean): void {
    for (const m of this.made.values()) {
      if (m.spin && moving) m.spin.rotation.z -= dt * (m.lay.spin?.speed ?? 1);
      if (!m.pops.length) continue; let busy = false;
      // A springy arrival: up past full size and back.
      for (const p of m.pops) { p.t += dt; const t = Math.min(1, Math.max(0, p.t / 0.55)); if (t < 1) busy = true; const s = t <= 0 ? 0.001 : 1 + Math.pow(2, -9 * t) * Math.sin((t * 9 - 0.75) * 2.1) * -1; p.mesh.scale.set(Math.max(0.001, 2 - s) * (t > 0 ? 1 : 0.001), Math.max(0.001, s), Math.max(0.001, 2 - s) * (t > 0 ? 1 : 0.001)); }
      if (!busy) for (const p of m.pops) p.mesh.scale.setScalar(1);
    }
  }
}
