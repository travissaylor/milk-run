import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute } from 'three';

/** Loose triangles: three corners each, with a direction, a color and a surface (roughness, metal, glow, tint) for every corner. */
export class Soup { pos: number[] = []; nor: number[] = []; col: number[] = []; mat: number[] = [] }
/** A model the way the graphics chip gets it. `dir` has 4 bytes a corner, `tone` 8: color, a spare one, surface. */
export interface Raw { pos: Float32Array; dir: Int8Array; tone: Uint8Array; index: Uint16Array | Uint32Array }

/** The brightest lamp. Glow is kept as a part of this. */
export const GLOW = 2.5;
const byte = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));
/** Colors are kept as their square root, which leaves enough steps for the dark ones. */
export const shade = (linear: number): number => byte(Math.sqrt(Math.max(0, linear)));

/** A big railway has millions of corners and a phone has little room, so colors and directions take a byte each. */
export function mesh(r: Raw): BufferGeometry {
  const g = new BufferGeometry(), tone = new InterleavedBuffer(r.tone, 8);
  g.setAttribute('position', new BufferAttribute(r.pos, 3)); g.setAttribute('normal', new InterleavedBufferAttribute(new InterleavedBuffer(r.dir, 4), 3, 0, true));
  g.setAttribute('color', new InterleavedBufferAttribute(tone, 3, 0, true)); g.setAttribute('mat', new InterleavedBufferAttribute(tone, 4, 4, true)); g.setIndex(new BufferAttribute(r.index, 1)); return g;
}
export function raw(g: BufferGeometry): Raw {
  return { pos: g.getAttribute('position').array as Float32Array, dir: g.getAttribute('normal').array as Int8Array, tone: g.getAttribute('color').array as Uint8Array, index: g.getIndex()!.array as Uint16Array | Uint32Array };
}
/** Lets go of the copy in main memory once the graphics chip has its own. Only for a mesh that is never shown by another view. */
export function once(g: BufferGeometry): BufferGeometry {
  const drop = function (this: { array: unknown }): void { this.array = null; };
  g.computeBoundingSphere(); for (const n of ['normal', 'color']) (g.getAttribute(n) as InterleavedBufferAttribute).data.onUpload(drop); (g.getAttribute('position') as BufferAttribute).onUpload(drop); g.getIndex()!.onUpload(drop); return g;
}

/** Turns loose triangles into one mesh in which corners that are alike are kept once. */
export function weld(...soups: Soup[]): BufferGeometry {
  let n = 0; for (const s of soups) n += s.pos.length / 3;
  const pos = new Float32Array(n * 3), bits = new Uint32Array(pos.buffer), dir = new Int8Array(n * 4), turn = new Uint32Array(dir.buffer), tone = new Uint8Array(n * 8), look = new Uint32Array(tone.buffer), index = new Uint32Array(n);
  let size = 64; while (size < n * 2) size *= 2; const slots = new Int32Array(size).fill(-1); let made = 0, at = 0;
  for (const s of soups) for (let i = 0, c = s.pos.length / 3; i < c; i++) {
    const a = made * 3, b = made * 4, t = made * 8;
    for (let k = 0; k < 3; k++) { pos[a + k] = s.pos[i * 3 + k] + 0; dir[b + k] = Math.round(s.nor[i * 3 + k] * 127); tone[t + k] = shade(s.col[i * 3 + k]); }
    tone[t + 4] = byte(s.mat[i * 4]); tone[t + 5] = byte(s.mat[i * 4 + 1]); tone[t + 6] = byte(s.mat[i * 4 + 2] / GLOW); tone[t + 7] = byte(s.mat[i * 4 + 3]);
    let h = 17; for (const w of [bits[a], bits[a + 1], bits[a + 2], turn[made], look[made * 2], look[made * 2 + 1]]) { h = Math.imul(h ^ w, 0x9e3779b1); h ^= h >>> 15; } h &= size - 1;
    for (;;) {
      const q = slots[h]; if (q < 0) { slots[h] = made; index[at++] = made++; break; }
      if (bits[q * 3] === bits[a] && bits[q * 3 + 1] === bits[a + 1] && bits[q * 3 + 2] === bits[a + 2] && turn[q] === turn[made] && look[q * 2] === look[made * 2] && look[q * 2 + 1] === look[made * 2 + 1]) { index[at++] = q; break; }
      h = (h + 1) & (size - 1);
    }
  }
  return mesh({ pos: pos.slice(0, made * 3), dir: dir.slice(0, made * 4), tone: tone.slice(0, made * 8), index: made < 65536 ? new Uint16Array(index) : index });
}
