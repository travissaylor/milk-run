import { BufferAttribute, BufferGeometry, Color, Group, Mesh, type Material } from 'three';
import type { Game } from '../sim/game.ts';
import { BRIDGE, OVER, STATION, SURFACE, TUNNEL, type Net, type Node, type Seg } from '../sim/net.ts';
import { THROUGH } from '../sim/traffic.ts';
import { along, append, aside, FAN, farSide, LANE, nodeShift, point, roadOffset, shift, twoWay, yard, type Poly } from './curve.ts';
import { Kit, type Paint } from './kit.ts';

const BALLAST = new Color('#9b9080'), EDGE = new Color('#7d7364'), SLEEPER = new Color('#5a4030'), RAIL = new Color('#cfd4da'), RUST = new Color('#7c6558'), PALE = new Color('#c9c2b4'), GRIT = new Color('#aaa79f');
const DECK: Paint = { c: '#8a6440', rough: 0.8 }, BEAM: Paint = { c: '#6d4b30', rough: 0.75 }, STONE: Paint = { c: '#b3ab9a', rough: 0.85 }, COPE: Paint = { c: '#cdc6b6', rough: 0.8 }, DARK: Paint = { c: '#17140f', rough: 1 }, IRON: Paint = { c: '#565d68', rough: 0.45, metal: 0.4 };
/** Rails sit this far above the level the simulation works with. */
export const RAIL_TOP = 0.085;

class Strip {
  pos: number[] = []; nor: number[] = []; col: number[] = []; mat: number[] = [];
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], k: Color, rough: number, metal = 0): void { for (const v of [a, b, c, a, c, d]) { this.pos.push(v[0], v[1], v[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(k.r, k.g, k.b); this.mat.push(rough, metal, 0, 0); } }
  /** Heavy rail lies on pale sleepers and clean stone. */
  heavy = false;
  /** Ballast, sleepers and rails between two distances along a line. */
  lay(c: Poly, d0: number, d1: number, off: (d: number, dx: number, dy: number) => number | [number, number], bare = false, lift = 0): void {
    if (d1 - d0 < 0.02) return;
    const n = Math.max(1, Math.round((d1 - d0) / 0.24)), P = point(), spot = (d: number): [number, number, boolean] => { along(c, d, P); const o = off(d, P.dx, P.dy); return typeof o === 'number' ? [P.x - P.dy * o, P.y + P.dx * o, false] : [P.x + o[0], P.y + o[1], true]; };
    // Where a road swings across, its sleepers follow the road and not the line beside it.
    const row = (d: number) => { const [x, y, free] = spot(d), h = P.h + lift; let dx = P.dx, dy = P.dy; if (free) { const p = spot(d - 0.05), q = spot(d + 0.05), m = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; dx = (q[0] - p[0]) / m; dy = (q[1] - p[1]) / m; } return { x, y, h, nx: -dy, ny: dx, dx, dy }; };
    const at = (r: ReturnType<typeof row>, s: number, h: number) => [r.x + r.nx * s, r.h + h, r.y + r.ny * s];
    let a = row(d0);
    for (let i = 1; i <= n; i++) {
      const b = row(d0 + ((d1 - d0) * i) / n);
      if (!bare) { this.quad(at(a, -0.17, 0.036), at(a, 0.17, 0.036), at(b, 0.17, 0.036), at(b, -0.17, 0.036), [0, 1, 0], this.heavy ? GRIT : BALLAST, 0.96); for (const s of [-1, 1]) { const l = 0.8, q = [a.nx * s * l, 0.6, a.ny * s * l]; if (s > 0) this.quad(at(a, 0.17, 0.036), at(a, 0.27, -0.06), at(b, 0.27, -0.06), at(b, 0.17, 0.036), q, EDGE, 0.97); else this.quad(at(a, -0.27, -0.06), at(a, -0.17, 0.036), at(b, -0.17, 0.036), at(b, -0.27, -0.06), q, EDGE, 0.97); } }
      for (const s of [-1, 1]) { const u = s * 0.075, w = 0.011, t = 0.082, f = 0.046; this.quad(at(a, u - w, t), at(a, u + w, t), at(b, u + w, t), at(b, u - w, t), [0, 1, 0], RAIL, 0.25, 0.8); this.quad(at(a, u + w, t), at(a, u + w, f), at(b, u + w, f), at(b, u + w, t), [a.nx, 0.1, a.ny], RUST, 0.7, 0.2); this.quad(at(a, u - w, f), at(a, u - w, t), at(b, u - w, t), at(b, u - w, f), [-a.nx, 0.1, -a.ny], RUST, 0.7, 0.2); }
      a = b;
    }
    // Sleepers keep an even beat from the middle outwards, so joins do not show.
    const m = Math.max(1, Math.round((d1 - d0) / 0.165)), wood = this.heavy ? PALE : SLEEPER;
    for (let i = 0; i < m; i++) { const r = row(d0 + ((d1 - d0) * (i + 0.5)) / m), k = 0.028, W = 0.128, T = 0.058, q = (u: number, v: number, h: number) => [r.x + r.dx * u + r.nx * v, r.h + h, r.y + r.dy * u + r.ny * v]; this.quad(q(-k, -W, T), q(-k, W, T), q(k, W, T), q(k, -W, T), [0, 1, 0], wood, 0.85); this.quad(q(k, -W, T), q(k, W, T), q(k, W, 0.03), q(k, -W, 0.03), [r.dx, 0.2, r.dy], wood, 0.85); this.quad(q(-k, W, T), q(-k, -W, T), q(-k, -W, 0.03), q(-k, W, 0.03), [-r.dx, 0.2, -r.dy], wood, 0.85); this.quad(q(k, W, T), q(-k, W, T), q(-k, W, 0.03), q(k, W, 0.03), [r.nx, 0.2, r.ny], wood, 0.85); }
  }
  geometry(extra?: BufferGeometry): BufferGeometry {
    const g = new BufferGeometry(), put = (name: string, own: number[], size: number) => { const e = extra?.getAttribute(name).array as Float32Array | undefined, a = new Float32Array(own.length + (e?.length ?? 0)); a.set(own); if (e) a.set(e, own.length); g.setAttribute(name, new BufferAttribute(a, size)); };
    put('position', this.pos, 3); put('normal', this.nor, 3); put('color', this.col, 3); put('mat', this.mat, 4); return g;
  }
}

/** Draws the network. Every segment and every junction is its own small mesh, rebuilt only when something about it changes. */
export class Tracks {
  group = new Group(); private made = new Map<string, Mesh>();
  constructor(private game: Game, private mat: Material, private ground: (x: number, y: number) => number) {}
  dispose(): void { for (const m of this.made.values()) m.geometry.dispose(); this.made.clear(); }
  update(): void {
    const { net } = this.game, keep = new Set<string>();
    const piece = (key: string, make: () => BufferGeometry, cast: boolean) => { keep.add(key); if (this.made.has(key)) return; const m = new Mesh(make(), this.mat); m.receiveShadow = true; m.castShadow = cast; m.matrixAutoUpdate = false; this.made.set(key, m); this.group.add(m); };
    for (const s of net.segs.values()) {
      const a = net.nodes.get(s.a)!, b = net.nodes.get(s.b)!, look = `${s.type}${s.double ? 'd' : ''}${s.stone ? 's' : ''}${s.fast ? 'f' : ''}`;
      if (s.type === STATION) { const p = this.game.platforms(s.place), ends = `${a.segs.length > 1 ? 1 : 0}${b.segs.length > 1 ? 1 : 0}`; piece(`s${s.id}:${p}:${ends}`, () => this.station(net, s, p, a, b), false); }
      else piece(`l${s.id}:${look}:${s.pts[0]},${s.pts[1]},${s.kinds.length}:${a.place >= 0}${b.place >= 0}${this.joined(net, a, s)}${this.joined(net, b, s)}`, () => this.line(net, s, a, b), s.kinds.some((k) => k !== SURFACE));
    }
    for (const n of net.nodes.values()) { const key = `n${n.id}:${n.place >= 0 ? this.game.platforms(n.place) : ''}:${n.segs.map((v) => { const s = net.segs.get(v)!; return `${v}${twoWay(s) ? 'w' : ''}`; }).join()}`; if (n.segs.length > 1) piece(key, () => this.junction(net, n), false); }
    for (const [k, m] of this.made) if (!keep.has(k)) { this.group.remove(m); m.geometry.dispose(); this.made.delete(k); }
  }
  private joined(net: Net, n: Node, s: Seg): boolean { return n.segs.length === 2 && n.place < 0 && twoWay(s) && twoWay(net.segs.get(n.segs.find((v) => v !== s.id)!)!); }
  private endStep(s: Seg, node: number): number { return s.a === node ? s.cum[1] : s.len - s.cum[s.cum.length - 2]; }

  private station(net: Net, s: Seg, platforms: number, a: Node, b: Node): BufferGeometry {
    const out = new Strip(), c: Poly = { p: [], cum: [] }; append(c, s, false); const slots = [THROUGH, ...Array.from({ length: platforms }, (_, i) => i)], k = new Kit(); void net;
    for (const slot of slots) {
      const o = roadOffset(s, slot), d0 = a.segs.length > 1 ? s.cum[1] : -0.35, d1 = b.segs.length > 1 ? s.cum[s.cum.length - 2] : s.len + 0.35; out.lay(c, d0, d1, () => o);
      // Buffer stops where the rails just end.
      const P = point(); for (const [free, d, r] of [[a.segs.length < 2, d0, 180], [b.segs.length < 2, d1, 0]] as const) if (free) { along(c, d, P); const yaw = (-Math.atan2(P.dy, P.dx) * 180) / Math.PI + r; k.at(P.x - P.dy * o, P.h + 0.04, P.y + P.dx * o, () => { for (const z of [-0.075, 0.075]) { k.rod([-0.12, 0.0, z], [0.0, 0.14, z], 0.012, IRON); k.box(0, 0, z, 0.025, 0.15, 0.025, IRON, 0.003); } k.box(-0.02, 0.11, 0, 0.03, 0.055, 0.26, { c: '#c9382e', rough: 0.4 }, 0.005); k.box(-0.037, 0.125, 0, 0.004, 0.025, 0.09, { c: '#f3e7c8', rough: 0.4 }, 0); }, 0, yaw); }
    }
    // Raised platforms between the roads, with a pale edge.
    const mid = point(), axis = farSide(s); along(c, s.len / 2, mid); const yaw = (-Math.atan2(mid.dy, mid.dx) * 180) / Math.PI, long = Math.min(s.len, 4) * 0.94;
    const slab = (o: number, w: number) => k.at(mid.x - mid.dy * o * axis, mid.h, mid.y + mid.dx * o * axis, () => { k.box(0, -0.08, 0, long, 0.205, w, { c: '#b5a88f', rough: 0.85 }, 0.012); for (const e of [-1, 1]) k.box(0, 0.121, e * (w / 2 - 0.025), long - 0.02, 0.008, 0.035, { c: '#efe6cf', rough: 0.7 }, 0); }, 0, yaw);
    slab(-0.72, platforms > 2 ? 0.56 : 0.58); if (platforms > 1) slab(0.6, 0.35); if (platforms > 3) slab(1.44, 0.56);
    return out.geometry(k.geometry());
  }
  private line(net: Net, s: Seg, a: Node, b: Node): BufferGeometry {
    const out = new Strip(), c: Poly = { p: [], cum: [] }; out.heavy = s.fast; append(c, s, false); const half = s.len / 2, d0 = a.place >= 0 ? Math.min(FAN, half) : a.segs.length > 1 ? this.endStep(s, a.id) : 0, d1 = s.len - (b.place >= 0 ? Math.min(FAN, half) : b.segs.length > 1 ? this.endStep(s, b.id) : 0);
    const other = (n: Node) => (n.segs.length === 2 ? net.segs.get(n.segs.find((v) => v !== s.id)!)! : null), o0 = nodeShift(net, a, other(a), LANE, s, LANE), o1 = nodeShift(net, b, s, LANE, other(b), LANE);
    const lanes = twoWay(s) ? [1, -1] : [0], off = (sign: number) => (d: number) => (sign ? sign * shift(LANE, a.place >= 0 ? LANE : o0, b.place >= 0 ? LANE : o1, d, s.len, a.place >= 0, b.place >= 0) : 0);
    // Bridges carry the rails on planks, and nothing is laid where the hill hides it.
    for (let i = 0; i < s.kinds.length;) { let j = i; while (j < s.kinds.length && (s.kinds[j] === s.kinds[i])) j++; const x0 = Math.max(d0, s.cum[i]), x1 = Math.min(d1, s.cum[j]); if (x1 > x0) for (const l of lanes) if (s.kinds[i] === TUNNEL) { out.lay(c, x0, Math.min(x1, x0 + 0.5), off(l)); out.lay(c, Math.max(x0, x1 - 0.5), x1, off(l)); } else out.lay(c, x0, x1, off(l), s.kinds[i] !== SURFACE); i = j; }
    return out.geometry(this.works(s, c));
  }
  private junction(net: Net, n: Node): BufferGeometry {
    const out = new Strip(); let k = 0;
    for (let i = 0; i < n.segs.length; i++) for (let j = 0; j < n.segs.length; j++) {
      const p = net.segs.get(n.segs[i])!, q = net.segs.get(n.segs[j])!; if (i === j || !net.passes(n, p, q)) continue;
      const st = p.type === STATION ? p : q.type === STATION ? q : null; if (n.place >= 0 ? p !== st : j < i && !(twoWay(p) || twoWay(q))) continue;
      const c: Poly = { p: [], cum: [] }; append(c, p, p.a === n.id); const at = p.len; append(c, q, q.b === n.id); const lift = 0.0012 * k++;
      if (st) {
        // The yard: every road fans out from the line and back.
        const slots = [THROUGH, ...Array.from({ length: this.game.platforms(n.place) }, (_, v) => v)], len = Math.min(FAN, q.len / 2), sign = p.a === n.id ? -1 : 1, across = yard(net, n, true)!;
        for (const slot of slots) for (const lane of twoWay(q) ? [LANE, -LANE] : [0]) { const o = roadOffset(st, slot) * sign; out.lay(c, at - this.endStep(p, n.id), at + len, (d, dx, dy) => (d < at ? [across[0] * o, across[1] * o] : aside(lane, o, lane, d - at, q.len, across, null, dx, dy)), false, lift); }
        continue;
      }
      const oN = nodeShift(net, n, p, LANE, q, LANE), fp = (d: number) => (twoWay(p) ? shift(LANE, 0, oN, d, p.len, false, false) : 0), fq = (d: number) => (twoWay(q) ? shift(LANE, oN, 0, d - at, q.len, false, false) : 0);
      out.lay(c, at - this.endStep(p, n.id), at + this.endStep(q, n.id), (d) => (d < at ? fp(d) : fq(d)), false, lift);
    }
    return out.geometry();
  }

  /** Bridges, arches and tunnel mouths along a segment. */
  private works(s: Seg, c: Poly): BufferGeometry {
    const k = new Kit(), P = point(), w = twoWay(s) ? 0.98 : 0.5, place = (d: number, fn: (h: number) => void, out = 0) => { along(c, d, P); const yaw = (-Math.atan2(P.dy, P.dx) * 180) / Math.PI + out; k.at(P.x, P.h, P.y, () => fn(P.h), 0, yaw); };
    for (let i = 0; i < s.kinds.length;) {
      const kind = s.kinds[i]; let j = i; while (j < s.kinds.length && s.kinds[j] === kind) j++;
      if (kind === BRIDGE || kind === OVER) {
        const a = s.cum[i], b = s.cum[j], n = Math.max(2, Math.round((b - a) / 0.25)), step = (b - a) / n;
        for (let q = 0; q < n; q++) place(a + (q + 0.5) * step, () => {
          if (s.stone) { k.box(0, -0.1, 0, step + 0.01, 0.115, w + 0.06, STONE, 0); for (const z of [-1, 1]) k.box(0, 0.01, z * (w / 2 + 0.02), step + 0.01, 0.1, 0.05, COPE, 0.006); }
          else { k.box(0, 0, 0, step * 0.86, 0.03, w, DECK, 0.003); for (const z of [-1, 1]) { k.box(0, -0.075, z * (w / 2 - 0.07), step + 0.01, 0.075, 0.05, BEAM, 0); k.box(0, 0.115, z * (w / 2 - 0.012), step + 0.01, 0.014, 0.016, BEAM, 0); k.box(0, 0.02, z * (w / 2 - 0.012), 0.018, 0.1, 0.018, BEAM, 0); } }
        });
        const piers = Math.max(1, Math.round((b - a) / (s.stone ? 1.5 : 1)));
        for (let q = 0; q <= piers; q++) { const end = q === 0 || q === piers; place(a + ((b - a) * q) / piers, (h) => {
          const deep = h - Math.max(-0.55, this.ground(P.x, P.y)) + 0.06; if (kind === OVER && !end) return;
          if (end) { k.box(0, -Math.max(deep, 0.16), 0, 0.2, Math.max(deep, 0.16) + 0.02, w + 0.1, STONE, 0.012); return; }
          if (deep < 0.12) return;
          if (s.stone) { k.box(0, -deep, 0, 0.26, deep - 0.06, w + 0.02, STONE, 0.02); for (const e of [-1, 1]) for (let t = 0; t < 4; t++) k.box(e * (0.17 + t * 0.09), -0.12 - (3 - t) * (3 - t) * 0.022, 0, 0.1, 0.05 + (3 - t) * (3 - t) * 0.022, w, STONE, 0); }
          else { for (const z of [-1, 1]) k.rod([0, -deep, z * (w / 2 + deep * 0.09)], [0, -0.06, z * (w / 2 - 0.09)], 0.026, BEAM, 6); k.box(0, -0.1, 0, 0.07, 0.045, w, BEAM, 0.004); for (let y = 0.24; y < deep - 0.1; y += 0.42) { k.rod([0.02, -y - 0.3, w / 2 - 0.02], [0.02, -y, -w / 2 + 0.04], 0.011, BEAM, 4); k.rod([-0.02, -y - 0.3, -w / 2 + 0.02], [-0.02, -y, w / 2 - 0.04], 0.011, BEAM, 4); } }
        }); }
      }
      if (kind === TUNNEL) for (const [d, out] of [[s.cum[i], 180], [s.cum[j], 0]] as const) place(d, () => {
        const h = 0.56, r = w / 2 + 0.03; k.box(-0.16, 0.0, 0, 0.02, h * 0.98, w + 0.02, DARK, 0);
        for (const z of [-1, 1]) k.box(-0.04, -0.12, z * (r + 0.075), 0.24, h * 0.86, 0.17, STONE, 0.012);
        for (let t = 0; t <= 6; t++) { const a = (t / 6) * Math.PI; k.at(-0.02, h * 0.56 + Math.sin(a) * h * 0.4, Math.cos(a) * (r + 0.02), () => k.box(0, -0.055, 0, 0.26, 0.11, 0.17 + r * 0.22, COPE, 0.008), 90 - (a * 180) / Math.PI); }
        k.box(-0.06, h * 1.0, 0, 0.18, 0.13, w + 0.5, STONE, 0.012); k.box(-0.05, h * 1.0 + 0.12, 0, 0.24, 0.045, w + 0.58, COPE, 0.01);
        for (const z of [-1, 1]) k.at(-0.02, -0.12, z * (r + 0.3), () => k.box(0, 0, 0, 0.12, h * 0.9, 0.36, STONE, 0.012), 0, z * -28);
      }, out);
      i = j;
    }
    return k.geometry();
  }
}
