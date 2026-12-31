import { Color, Matrix4, Quaternion, Vector3, type Group, type Material } from 'three';
import { kit } from './kit.ts';
import { Pool } from './pool.ts';

interface Bit { x: number; y: number; h: number; vx: number; vy: number; vh: number; a: Vector3; r: number; w: number; life: number; full: number; c: Color; s: number; fall: number }
const COLORS = ['#d8433b', '#f0c04a', '#3f8f5a', '#2f7fc1', '#f6efdd', '#e88aa4'].map((c) => new Color(c)), m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3();
/** Paper confetti and little sparks, for the good moments. */
export class Bits {
  private pool: Pool; private list: Bit[] = [];
  constructor(group: Group, mat: Material) { this.pool = new Pool(group, kit((k) => { k.box(0, 0, 0, 0.075, 0.008, 0.05, { c: '#ffffff', rough: 0.8, tint: 1 }, 0); }), mat, 160, false, false); }
  /** Throws a handful of paper up from a point. */
  burst(x: number, y: number, h: number, n: number, up = 3.4, wide = 1.3): void { for (let i = 0; i < n && this.list.length < 260; i++) { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * wide; this.list.push({ x, y, h, vx: Math.cos(a) * r, vy: Math.sin(a) * r, vh: up * (0.55 + Math.random() * 0.6), a: new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), r: Math.random() * 6, w: 4 + Math.random() * 9, life: 0, full: 2.6 + Math.random() * 1.6, c: COLORS[i % COLORS.length], s: 0.8 + Math.random() * 0.7, fall: 0.5 + Math.random() * 0.35 }); } }
  tick(dt: number): void {
    if (!this.list.length && !this.pool.n) return; this.pool.begin(); this.list = this.list.filter((b) => (b.life += dt) < b.full);
    for (const b of this.list) { b.vh = Math.max(-b.fall, b.vh - 5.4 * dt); const drag = Math.exp(-dt * 1.4); b.vx *= drag; b.vy *= drag; b.x += (b.vx + Math.sin(b.life * 3 + b.r) * 0.15) * dt; b.y += b.vy * dt; b.h += b.vh * dt; b.r += b.w * dt; const k = b.s * Math.min(1, (b.full - b.life) * 3); this.pool.add(m.compose(p.set(b.x, b.h, b.y), q.setFromAxisAngle(b.a, b.r), s.set(k, k, k)), b.c); }
    this.pool.end();
  }
}
