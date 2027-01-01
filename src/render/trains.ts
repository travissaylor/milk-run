import { Color, Group, Matrix4, Quaternion, Vector3, type Material } from 'three';
import { LINE_COLORS, type Game, type Train } from '../sim/game.ts';
import { CAR_LEN, CARS, ENGINE_LEN, GOODS, kin } from '../sim/goods.ts';
import { DT, SHED, type Step } from '../sim/traffic.ts';
import { CAR_MODELS, ENGINE_MODELS, hatSpot, LOADS, PLOUGH, rodModel, wheelModel } from './engines.ts';
import { kit } from './kit.ts';
import { HATS } from './things.ts';
import { point, Trace } from './curve.ts';
import { OWN, Pool, type Puffs } from './pool.ts';
import { RAIL_TOP } from './track.ts';

/** How each good looks as a heap, a stack or a load of logs. */
export const LOAD_LOOK: Record<string, [kind: 'heap' | 'stack' | 'logs', color: string]> = {
  grain: ['heap', '#e3bb55'], timber: ['logs', '#8a6440'], planks: ['stack', '#dcb274'], coal: ['heap', '#2b2b31'], stone: ['heap', '#b1ada2'], bricks: ['stack', '#c0593a'], salt: ['heap', '#f3f4f4'], peat: ['stack', '#5a4031'], reeds: ['heap', '#b4b266'], copper: ['heap', '#c97c4d'], sand: ['heap', '#ecd396'], clay: ['heap', '#b9764e'],
};
export const PAINTS = ['', '#d8433b', '#2f7fc1', '#3f9b57', '#e8a021', '#8a56b0', '#e0709a', '#2c3140', '#f0e6cf', '#3aa6a0', '#8c2f39', '#c9a227', '#7fb7d9', '#e8793a', '#9bb84a', '#6a4632', '#f2c14e', '#9a86b8', '#dfe9ee', '#b8673a', '#6f7f3a', '#6b7c8c', '#ee8674', '#a5dbc2', '#4b3c7d', '#b64a78', '#b8335f', '#5f7fd6', '#1d1e24', '#f4b183', '#1f6f78'];
export const PAINT_NAMES = ['As built', 'Signal red', 'River blue', 'Bottle green', 'Butter', 'Plum', 'Rose', 'Midnight', 'Cream', 'Sea glass', 'Old wine', 'Mustard', 'Early sky', 'Marmalade', 'New leaf', 'Cocoa', 'Gold leaf', 'Heather', 'First frost', 'Copper', 'Moss', 'Slate', 'Coral', 'Mint', 'Twilight', 'Best customer', 'Raspberry', 'Cornflower', 'Liquorice', 'Apricot', 'Lagoon'];
export const paintNo = (id: string): number => (id === 'gold' ? 16 : +id);
/** How large trains are drawn against the track, across and upwards. */
export const GIRTH = 1.16;

interface Seen { trace: Trace; wheel: number; puff: number; hop: number; turnAll: number; show: number; x: number; y: number; h: number; yaw: number; last: string }
export class Trains {
  group = new Group(); private bodies = new Map<string, Pool>(); private cars = new Map<string, Pool>(); private loads = new Map<string, Pool>(); private hats = new Map<string, Pool>(); private wheels: Pool; private rods: Pool; private seen = new Map<number, Seen>();
  private m = new Matrix4(); private q = new Quaternion(); private e = new Vector3(1, 1, 1); private lineColor = LINE_COLORS.map((v) => new Color(v)); private paint = PAINTS.map((v) => new Color(v || '#ffffff')); private loadColor = new Map<string, Color>();
  constructor(private game: Game, private mat: Material, private puffs: Puffs) { this.wheels = new Pool(this.group, wheelModel(), mat, 64, false, false); this.rods = new Pool(this.group, rodModel(), mat, 16, false, false); }
  where(id: number): Seen | undefined { return this.seen.get(id); }
  private pool(map: Map<string, Pool>, id: string, g: () => import('three').BufferGeometry): Pool { let p = map.get(id); if (!p) map.set(id, (p = new Pool(this.group, g(), this.mat, 8))); return p; }
  /** Draws all trains. `alpha` is how far time has run since the last step, `visible` leaves out what is off the screen. */
  update(dt: number, alpha: number, running: boolean, visible: (x: number, y: number) => boolean, glow: (x: number, y: number, h: number, yaw: number) => void, /** Time by the clock on the wall, which runs on while the game is paused. */ real = dt): void {
    for (const m of [this.bodies, this.cars, this.loads, this.hats]) for (const p of m.values()) p.begin(); this.wheels.begin(); this.rods.begin();
    const { net } = this.game, A = point(), B = point(), alive = new Set<number>();
    for (const t of this.game.trains) {
      alive.add(t.id); let v = this.seen.get(t.id); if (!v) this.seen.set(t.id, (v = { trace: new Trace(), wheel: 0, puff: 0, hop: 0, turnAll: 0, show: 0, x: 0, y: 0, h: 0, yaw: 0, last: '' }));
      const st = net.station.get(t.place), parked = t.phase !== 'run'; if (parked && st === undefined) { v.show = 0; continue; }
      const hidden = parked && t.slot === SHED; v.show = Math.min(1, Math.max(0, v.show + (hidden ? -real : real) * 2.5)); if (v.show <= 0) { continue; }
      let s = t.s, path: Step[] = t.path;
      if (parked) { const g = net.segs.get(st!)!; if (!hidden) v.last = `${t.slot}`; path = [{ seg: g.id, rev: t.rev, slot: hidden ? +(v.last || 100) : t.slot }]; s = (g.len + t.len) / 2; }
      v.trace.follow(net, parked ? { ...t, path } : t); s += running && !parked ? t.v * alpha * DT : 0;
      // A train that turns round is picked up, swung about and set down, as a hand would.
      let spin = 0, up = 0; if (t.turning > 0) { v.turnAll = Math.max(v.turnAll, t.turning); const k = 1 - Math.max(0, t.turning - (running ? alpha * DT : 0)) / v.turnAll, e = k * k * (3 - 2 * k); spin = (1 - e) * Math.PI; up = Math.sin(Math.min(1, k) * Math.PI) * 0.85; } else v.turnAll = 0;
      v.trace.at(s - t.len / 2, A); const cx = A.x, cy = A.y, ch = A.h; v.x = cx; v.y = cy; v.h = ch;
      if (!visible(cx, cy)) continue;
      const pose = (front: number, back: number): Matrix4 => {
        v!.trace.at(s - front, A); v!.trace.at(s - back, B); let x = (A.x + B.x) / 2, z = (A.y + B.y) / 2; const h = (A.h + B.h) / 2 + RAIL_TOP + up; let yaw = Math.atan2(-(A.y - B.y), A.x - B.x); const pitch = Math.atan2(A.h - B.h, Math.hypot(A.x - B.x, A.y - B.y));
        if (spin) { const dx = x - cx, dz = z - cy, c = Math.cos(spin), n = Math.sin(spin); x = cx + dx * c + dz * n; z = cy - dx * n + dz * c; yaw += spin; }
        this.q.setFromAxisAngle(this.e.set(0, 1, 0), yaw); q2.setFromAxisAngle(this.e.set(0, 0, 1), pitch); this.q.multiply(q2); return this.m.compose(p3.set(x, h, z), this.q, this.e.set(v!.show, v!.show * GIRTH, v!.show * GIRTH));
      };
      const model = ENGINE_MODELS[t.engine], line = this.game.lineOf(t), lc = line ? this.lineColor[line.color % this.lineColor.length] : OWN, M = pose(0.13, ENGINE_LEN - 0.13); v.yaw = Math.atan2(-(A.y - B.y), A.x - B.x) + spin;
      const jig = t.v > 0.05 && running ? Math.sin(v.wheel * 6) * 0.0035 : 0; M.elements[13] += jig; this.pool(this.bodies, t.engine, () => model.body).add(M, t.paint ? this.paint[t.paint] : OWN);
      v.wheel += (running ? t.v : 0) * dt; if (t.v < 0.02 && !running) v.wheel += 0; m2.copy(M);
      if (t.hat && HATS[t.hat]) { const [hx, hy] = hatSpot(t.engine); this.pool(this.hats, t.hat, () => kit(HATS[t.hat])).add(m3.copy(M).multiply(m4.makeTranslation(hx, hy, 0))); }
      if (t.plough) this.pool(this.hats, '/plough', () => PLOUGH).add(M);
      for (const [x, r] of model.wheels) for (const side of [-1, 1]) { m3.makeTranslation(x, r, side * 0.092); m4.makeRotationZ(-v.wheel / r + (side > 0 ? Math.PI / 2 : 0)); m3.multiply(m4).multiply(m4.makeScale(r, r, 0.2 * side)); this.wheels.add(m4.multiplyMatrices(m2, m3)); }
      if (model.rod) { const r = model.wheels[0][1], a = -v.wheel / r; for (const side of [-1, 1]) { const b = a + (side > 0 ? Math.PI / 2 : 0); m3.makeTranslation((model.rod[0] + model.rod[1]) / 2 + Math.cos(b) * r * 0.42, r + Math.sin(b) * r * 0.42, side * 0.125).multiply(m4.makeScale(model.rod[1] - model.rod[0] + 0.03, 1, 1)); this.rods.add(m4.multiplyMatrices(m2, m3)); } }
      glow(A.x + (A.x - B.x) * 0.9, A.y + (A.y - B.y) * 0.9, A.h + 0.06, v.yaw);
      if (model.chimney && running && v.show > 0.5) {
        const climbing = Math.max(0, A.dh), work = parked ? 0.35 : 0.8 + climbing * 5 + (t.v < 0.6 ? 0.8 : 0); v.puff += dt * (parked ? 0.8 : 1.6 + t.v * 3.2);
        if (v.puff > 1) { v.puff -= 1; p3.set(model.chimney[0], model.chimney[1], 0).applyMatrix4(m2); this.puffs.puff(p3.x, p3.y, p3.z, { size: 0.07, to: 0.24 + work * 0.13, life: 1.1 + work * 0.35, vx: (A.dx * t.v * 0.25), vz: A.dy * t.v * 0.25, vy: 0.4 + work * 0.1, white: 1 - Math.min(0.55, climbing * 3) }); }
      }
      let at = ENGINE_LEN; const left = new Map<string, number>(); for (const b of t.load) left.set(b.g, (left.get(b.g) ?? 0) + b.n);
      for (const car of t.cars) {
        const K = pose(at + 0.08, at + CAR_LEN - 0.08); at += CAR_LEN; this.pool(this.cars, car, () => CAR_MODELS[car]).add(K, lc);
        if (kin(car) === 'open') for (const [g, n] of left) if (n > 0 && GOODS[g].car === 'open') { const holds = CARS[car].holds; const [kind, col] = LOAD_LOOK[g] ?? ['heap', '#ccb48a']; let c = this.loadColor.get(g); if (!c) this.loadColor.set(g, (c = new Color(col))); const f = Math.min(1, n / holds); m3.copy(K); m3.elements[13] += (car === 'big' ? 0.08 : 0) - (1 - f) * (car === 'big' ? 0.13 : 0.07); this.pool(this.loads, kind, () => LOADS[kind]).add(m3, c); left.set(g, n - holds); break; }
      }
    }
    for (const id of [...this.seen.keys()]) if (!alive.has(id)) this.seen.delete(id);
    for (const m of [this.bodies, this.cars, this.loads, this.hats]) for (const p of m.values()) p.end(); this.wheels.end(); this.rods.end();
  }
}
const q2 = new Quaternion(), p3 = new Vector3(), m2 = new Matrix4(), m3 = new Matrix4(), m4 = new Matrix4();
export type { Train };
