import { BufferAttribute, BufferGeometry, Color, Euler, Matrix4, Quaternion, Vector3 } from 'three';

/** How a painted surface behaves: roughness, metal, glow at night, and how much of the owner's paint it takes. */
export interface Paint { c: number | string; rough?: number; metal?: number; glow?: number; tint?: number }
type P = Paint | number | string;
const tmp = new Vector3(), n1 = new Vector3(), n2 = new Vector3(), n3 = new Vector3();

/** Builds toy models from simple turned and sawn pieces. All pieces end up in one mesh. */
export class Kit {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private mat: number[] = [];
  private stack: Matrix4[] = [new Matrix4()];
  private color = new Color(); private m = [0.7, 0, 0, 0];

  get tris(): number { return this.pos.length / 9; }
  private paint(p: P): void { const q: Paint = typeof p === 'object' ? p : { c: p }; this.color.set(q.c); this.m = [q.rough ?? 0.62, q.metal ?? 0, q.glow ?? 0, q.tint ?? 0]; }
  /** Runs `fn` with everything it adds moved, turned (degrees) and scaled. */
  at(x: number, y: number, z: number, fn: () => void, rx = 0, ry = 0, rz = 0, s: number | [number, number, number] = 1): this {
    const d = Math.PI / 180, sc = typeof s === 'number' ? new Vector3(s, s, s) : new Vector3(...s);
    const m = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx * d, ry * d, rz * d, 'YXZ')), sc);
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m)); fn(); this.stack.pop(); return this;
  }
  /** Pieces that bulge outwards name their middle here, so every face can turn away from it. */
  private mid: Vector3 | null = null;
  private tri(a: Vector3, b: Vector3, c: Vector3, na?: Vector3, nb?: Vector3, nc?: Vector3): void {
    const face = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)), out = na ? na : this.mid ? new Vector3().add(a).add(b).add(c).divideScalar(3).sub(this.mid) : null;
    if (out && face.dot(out) < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; }
    const m = this.stack[this.stack.length - 1], flip = m.determinant() < 0;
    const pts = [a.clone().applyMatrix4(m), b.clone().applyMatrix4(m), c.clone().applyMatrix4(m)];
    let ns: Vector3[];
    if (na && nb && nc) { const q = new Matrix4().copy(m).invert().transpose(); ns = [na, nb, nc].map((v) => v.clone().transformDirection(q)); }
    else { const f = tmp.subVectors(pts[1], pts[0]).cross(n1.subVectors(pts[2], pts[0])).normalize().clone(); if (flip) f.negate(); ns = [f, f, f]; }
    const order = flip ? [0, 2, 1] : [0, 1, 2];
    for (const i of order) { this.pos.push(pts[i].x, pts[i].y, pts[i].z); this.nor.push(ns[i].x, ns[i].y, ns[i].z); this.col.push(this.color.r, this.color.g, this.color.b); this.mat.push(...this.m); }
  }
  private quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, na?: Vector3, nb?: Vector3, nc?: Vector3, nd?: Vector3): void { this.tri(a, b, c, na, nb, nc); this.tri(a, c, d, na, nc, nd); }

  /** A flat patch that faces upwards. */
  quad3(a: number[], b: number[], c: number[], d: number[], p: P): this { this.paint(p); const V = (q: number[]) => new Vector3(q[0], q[1], q[2]); this.mid = V(a).add(V(c)).multiplyScalar(0.5); this.mid.y -= 5; this.quad(V(a), V(b), V(c), V(d)); this.mid = null; return this; }
  /** A block of wood with its edges sanded. x,y,z is the middle of the bottom. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, p: P, bevel = Math.min(w, h, d) * 0.12): this {
    this.paint(p); const X = w / 2, Z = d / 2, b = Math.min(bevel, X * 0.98, Z * 0.98, h * 0.49), V = (a: number, e: number, c: number) => new Vector3(x + a, y + e, z + c);
    this.mid = V(0, h / 2, 0);
    if (b <= 0.0005) {
      const q = [V(-X, 0, -Z), V(X, 0, -Z), V(X, 0, Z), V(-X, 0, Z), V(-X, h, -Z), V(X, h, -Z), V(X, h, Z), V(-X, h, Z)];
      for (const [i, j, k, l] of [[7, 6, 5, 4], [3, 2, 6, 7], [2, 1, 5, 6], [1, 0, 4, 5], [0, 3, 7, 4]]) this.quad(q[i], q[j], q[k], q[l]);
      this.mid = null; return this;
    }
    // The three inner rectangles meet in strips and small corner pieces.
    const c = (sx: number, sy: number, sz: number, ax: number) => V(sx * (ax === 0 ? X : X - b), sy > 0 ? (ax === 1 ? h : h - b) : (ax === 1 ? 0 : b), sz * (ax === 2 ? Z : Z - b));
    const F = [-1, 1];
    for (const s of F) {
      const px = [c(s, -1, s, 0), c(s, -1, -s, 0), c(s, 1, -s, 0), c(s, 1, s, 0)]; this.quad(px[0], px[1], px[2], px[3]);
      const pz = [c(-s, -1, s, 2), c(s, -1, s, 2), c(s, 1, s, 2), c(-s, 1, s, 2)]; this.quad(pz[0], pz[1], pz[2], pz[3]);
    }
    this.quad(c(-1, 1, 1, 1), c(1, 1, 1, 1), c(1, 1, -1, 1), c(-1, 1, -1, 1));
    for (const s of F) {
      this.quad(c(-1, 1, s, s > 0 ? 2 : 1), c(1, 1, s, s > 0 ? 2 : 1), c(1, 1, s, s > 0 ? 1 : 2), c(-1, 1, s, s > 0 ? 1 : 2));
      this.quad(c(s, 1, 1, s > 0 ? 0 : 1), c(s, 1, -1, s > 0 ? 0 : 1), c(s, 1, -1, s > 0 ? 1 : 0), c(s, 1, 1, s > 0 ? 1 : 0));
      for (const t of F) { const A = c(s, -1, t, 0), B = c(s, -1, t, 2), C = c(s, 1, t, 2), D = c(s, 1, t, 0); if (s * t > 0) this.quad(B, A, D, C); else this.quad(A, B, C, D); const e = c(s, 1, t, 1); if (s * t > 0) this.tri(C, D, e); else this.tri(D, C, e); }
    }
    this.mid = null; return this;
  }
  /** A turned piece: rings of [radius, height] from bottom to top, around the y axis. */
  lathe(x: number, y: number, z: number, rings: [number, number][], p: P, sides = 14, smooth = true): this {
    this.paint(p);
    const ring = ([r, h]: [number, number], i: number) => { const a = (i / sides) * Math.PI * 2; return new Vector3(x + Math.cos(a) * r, y + h, z + Math.sin(a) * r); };
    for (let k = 0; k + 1 < rings.length; k++) {
      const [r0, h0] = rings[k], [r1, h1] = rings[k + 1], l = Math.hypot(r1 - r0, h1 - h0) || 1, ny = (r0 - r1) / l, nr = (h1 - h0) / l;
      const slope = (j: number) => { if (j < 0 || j + 1 >= rings.length) return [nr, ny]; const [a, b] = [rings[j], rings[j + 1]], q = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / q, (a[0] - b[0]) / q]; };
      const soft = (j: number) => { const o = slope(j); return o[0] * nr + o[1] * ny > 0.72 ? [(o[0] + nr) / 2, (o[1] + ny) / 2] : [nr, ny]; }, low = soft(k - 1), top = soft(k + 1);
      for (let i = 0; i < sides; i++) {
        const N = (j: number, s: number[]) => { const a = (j / sides) * Math.PI * 2; return new Vector3(Math.cos(a) * s[0], s[1], Math.sin(a) * s[0]).normalize(); };
        const A = ring(rings[k], i), B = ring(rings[k], i + 1), C = ring(rings[k + 1], i + 1), D = ring(rings[k + 1], i);
        if (smooth) { if (r0 > 1e-5) this.tri(A, C, B, N(i, low), N(i + 1, top), N(i + 1, low)); if (r1 > 1e-5) this.tri(A, D, C, N(i, low), N(i, top), N(i + 1, top)); }
        else { if (r0 > 1e-5) this.tri(A, C, B); if (r1 > 1e-5) this.tri(A, D, C); }
      }
    }
    return this;
  }
  /** An upright cylinder with softened rims. */
  cyl(x: number, y: number, z: number, r: number, h: number, p: P, sides = 14, r2 = r): this { const b = Math.min(r, r2, h) * 0.14; return this.lathe(x, y, z, [[0, 0], [r - b, 0], [r, b], [r2, h - b], [r2 - b, h], [0, h]], p, sides); }
  cone(x: number, y: number, z: number, r: number, h: number, p: P, sides = 14): this { return this.lathe(x, y, z, [[0, 0], [r, 0], [0, h]], p, sides); }
  ball(x: number, y: number, z: number, r: number, p: P, sides = 12, squash = 1): this { const rings: [number, number][] = [], n = Math.max(4, sides >> 1); for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI; rings.push([Math.max(0, Math.cos(a) * r), (Math.sin(a) * r) * squash + r * squash]); } return this.lathe(x, y - r * squash, z, rings, p, sides); }
  /** A round bar between two points. */
  rod(a: [number, number, number], b: [number, number, number], r: number, p: P, sides = 6): this {
    this.paint(p); const A = new Vector3(...a), B = new Vector3(...b), d = B.clone().sub(A).normalize(), u = (Math.abs(d.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).cross(d).normalize(), v = d.clone().cross(u);
    const N = (i: number) => { const t = (i / sides) * Math.PI * 2; return u.clone().multiplyScalar(Math.cos(t)).add(v.clone().multiplyScalar(Math.sin(t))); };
    for (let i = 0; i < sides; i++) { const n0 = N(i), n1b = N(i + 1), p0 = A.clone().addScaledVector(n0, r), p1 = A.clone().addScaledVector(n1b, r), q0 = B.clone().addScaledVector(n0, r), q1 = B.clone().addScaledVector(n1b, r); this.quad(p0, p1, q1, q0, n0, n1b, n1b, n0); this.tri(A, p1, p0); this.tri(B, q0, q1); }
    return this;
  }
  /** A flat shape in x,y pushed out along z, with its middle at z. Points run anticlockwise. */
  slab(z: number, depth: number, pts: [number, number][], p: P): this {
    this.paint(p); const f = pts.map(([x, y]) => new Vector3(x, y, z + depth / 2)), b = pts.map(([x, y]) => new Vector3(x, y, z - depth / 2)), n = pts.length;
    this.mid = new Vector3(pts.reduce((v, q) => v + q[0], 0) / n, pts.reduce((v, q) => v + q[1], 0) / n, z);
    for (let i = 1; i + 1 < n; i++) { this.tri(f[0], f[i], f[i + 1]); this.tri(b[0], b[i + 1], b[i]); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.quad(b[i], b[j], f[j], f[i]); }
    this.mid = null; return this;
  }
  /** A pitched roof along x, with eaves. Bottom middle at x,y,z. */
  roof(x: number, y: number, z: number, w: number, h: number, d: number, p: P, thick = 0.035): this {
    const D = d / 2; this.at(x, y, z, () => { for (const s of [1, -1]) this.paint(p), this.leaf(w, h, D, thick, s); }); return this;
  }
  private leaf(w: number, h: number, D: number, t: number, s: number): void {
    const X = w / 2, a = new Vector3(-X, h, 0), b = new Vector3(X, h, 0), c = new Vector3(X, 0, s * D), d = new Vector3(-X, 0, s * D), up = new Vector3(0, D, s * h).normalize().multiplyScalar(t);
    const [A, B, C, E] = [a, b, c, d].map((v) => v.clone().add(up)), Q = (p: Vector3, q: Vector3, r: Vector3, u: Vector3) => this.quad(p, q, r, u);
    this.mid = a.clone().add(b).add(c).add(d).add(A).add(B).add(C).add(E).divideScalar(8);
    Q(E, C, B, A); Q(d, c, C, E); Q(c, b, B, C); Q(a, d, E, A); Q(a, b, c, d); this.mid = null;
  }
  /** A ring lying flat around the y axis. */
  torus(x: number, y: number, z: number, R: number, r: number, p: P, sides = 14, tube = 6): this {
    this.paint(p); const V = (i: number, j: number) => { const a = (i / sides) * Math.PI * 2, b = (j / tube) * Math.PI * 2; n2.set(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)); n3.set(x + Math.cos(a) * (R + r * Math.cos(b)), y + r * Math.sin(b), z + Math.sin(a) * (R + r * Math.cos(b))); return [n3.clone(), n2.clone()] as const; };
    for (let i = 0; i < sides; i++) for (let j = 0; j < tube; j++) { const a = V(i, j), b = V(i, j + 1), c = V(i + 1, j + 1), d = V(i + 1, j); this.quad(a[0], b[0], c[0], d[0], a[1], b[1], c[1], d[1]); }
    return this;
  }
  /** A lumpy ball, for foliage and anything made of sponge or wool. */
  blob(x: number, y: number, z: number, r: number, p: P, seed = 1, rough = 0.16, detail = 7, squash = 1): this {
    this.paint(p); const rows = detail, cols = detail + 3, base = this.color.clone();
    const V = (i: number, j: number) => { const a = ((j % cols) / cols) * Math.PI * 2, b = -Math.PI / 2 + (i / rows) * Math.PI, k = 1 + (Math.sin(i * 12.9 + (j % cols) * 78.2 + seed * 37.7) * 43758.5 % 1) * rough * (i === 0 || i === rows ? 0 : 1); return new Vector3(x + Math.cos(b) * Math.cos(a) * r * k, y + Math.sin(b) * r * k * squash, z + Math.cos(b) * Math.sin(a) * r * k); };
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      // Lighter on top, darker underneath, like dyed sponge.
      this.color.copy(base).multiplyScalar(0.72 + 0.42 * (i / rows));
      this.mid = new Vector3(x, y, z); const A = V(i, j), B = V(i + 1, j), C = V(i + 1, j + 1), D = V(i, j + 1); if (i > 0) this.tri(A, C, D); if (i < rows - 1) this.tri(A, B, C);
    }
    this.mid = null; return this;
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3)); g.setAttribute('mat', new BufferAttribute(new Float32Array(this.mat), 4)); return g;
  }
}
export const kit = (fn: (k: Kit) => void): BufferGeometry => { const k = new Kit(); fn(k); return k.geometry(); };
