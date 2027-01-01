import type { BufferGeometry } from 'three';
import { Kit, type Paint } from './kit.ts';

/** Tin and brass for the trains. Engines face +x, stand on y = 0 (the top of the rail) and are 0.8 long. */
const BLACK: Paint = { c: '#23252b', rough: 0.42, metal: 0.35 }, IRON: Paint = { c: '#4a4e57', rough: 0.4, metal: 0.65 }, BRASS: Paint = { c: '#e2b04a', rough: 0.24, metal: 0.85 }, COPPER: Paint = { c: '#c9743f', rough: 0.28, metal: 0.85 };
const PAINT = (c: string): Paint => ({ c, rough: 0.3, metal: 0.12, tint: 1 }), CREAM: Paint = { c: '#f3e7c8', rough: 0.4 }, RED: Paint = { c: '#c2382f', rough: 0.35 }, LAMP: Paint = { c: '#ffe7a3', rough: 0.3, glow: 1.6 }, GLASS: Paint = { c: '#2e3d4a', rough: 0.12, metal: 0.2, glow: 0 }, LIT: Paint = { c: '#ffd98a', rough: 0.3, glow: 0.75 };

export interface EngineModel { body: BufferGeometry; /** x and radius of each pair of wheels, and which are coupled by a rod. */ wheels: [number, number][]; rod: [number, number] | null; chimney: [number, number] | null; length: number }

const barrel = (k: Kit, x0: number, x1: number, y: number, r: number, p: Paint, bands = 3) => {
  k.at(x0, y, 0, () => k.lathe(0, 0, 0, [[0, 0], [r * 0.96, 0], [r, 0.012], [r, x1 - x0 - 0.012], [r * 0.96, x1 - x0], [0, x1 - x0]], p, 16), 0, 0, -90);
  for (let i = 0; i < bands; i++) k.at(x0 + ((x1 - x0) * (i + 0.6)) / bands, y, 0, () => k.lathe(0, 0, 0, [[r, 0], [r + 0.005, 0.002], [r + 0.005, 0.01], [r, 0.012]], BRASS, 16), 0, 0, -90);
};
const smokebox = (k: Kit, x: number, y: number, r: number, len = 0.11) => {
  k.at(x, y, 0, () => k.lathe(0, 0, 0, [[0, 0], [r, 0], [r, len - 0.015], [r * 0.8, len], [r * 0.7, len + 0.012], [0, len + 0.022]], BLACK, 16), 0, 0, -90);
  k.at(x + len + 0.02, y, 0, () => k.lathe(0, 0, 0, [[0, 0], [r * 0.16, 0], [r * 0.12, 0.018], [0, 0.02]], BRASS, 8), 0, 0, -90);
};
const chimney = (k: Kit, x: number, y: number, h: number, r: number, cap: Paint = BRASS, flare = 1.35) => k.lathe(x, y, 0, [[r * 1.5, 0], [r, 0.02], [r * 0.9, h * 0.7], [r * flare, h * 0.86], [r * flare, h], [r * 0.7, h], [r * 0.6, h - 0.03], [0, h - 0.03]], cap === BRASS ? BLACK : cap, 12).lathe(x, y + h * 0.84, 0, [[r * flare * 1.04, 0], [r * flare * 1.08, 0.008], [r * flare * 1.04, 0.02]], cap, 12);
const dome = (k: Kit, x: number, y: number, r: number, h: number, p: Paint = BRASS) => k.lathe(x, y, 0, [[r * 1.25, 0], [r, 0.015], [r, h * 0.55], [r * 0.82, h * 0.83], [r * 0.4, h * 0.98], [0, h]], p, 12);
const buffers = (k: Kit, x: number, y = 0.1) => { k.box(x, y - 0.03, 0, 0.02, 0.055, 0.25, RED, 0.004); for (const z of [-0.085, 0.085]) k.at(x, y, z, () => { k.lathe(0, 0, 0, [[0.012, 0], [0.012, 0.028], [0.026, 0.03], [0.026, 0.04], [0, 0.042]], IRON, 8); }, 0, 0, x > 0 ? -90 : 90); };
const lamp = (k: Kit, x: number, y: number, z = 0, r = 0.022) => { k.box(x - 0.012, y - r, z, 0.03, r * 2.2, r * 2, BLACK, 0.004); k.at(x + 0.004, y, z, () => k.lathe(0, 0, 0, [[0, 0], [r * 0.8, 0], [r * 0.7, 0.008], [0, 0.012]], LAMP, 10), 0, 0, -90); };
/** A gently rounded roof along the track. */
const arch = (k: Kit, x: number, y: number, w: number, d: number, h: number, p: Paint, lip = 0.014) => k.at(x, y, 0, () => { const pts: [number, number][] = [[-d / 2, 0], [d / 2, 0]]; for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; pts.push([(Math.cos(a) * d) / 2, lip + Math.sin(a) * h]); } k.slab(0, w, pts, p); }, 0, 90);
/** A cab with windows on every side. */
const cab = (k: Kit, x: number, y: number, w: number, h: number, p: Paint, roof: Paint = CREAM, d = 0.25) => {
  k.box(x, y, 0, w, h * 0.52, d, p, 0.008); for (const s of [-1, 1]) { for (const e of [-1, 1]) k.box(x + e * (w / 2 - 0.012), y + h * 0.5, s * (d / 2 - 0.012), 0.022, h * 0.5, 0.022, p, 0.003); }
  k.box(x, y + h * 0.5, 0, w - 0.03, h * 0.46, d - 0.05, GLASS, 0.004);
  arch(k, x, y + h - 0.012, w + 0.05, d + 0.035, 0.045, roof);
};
const board = (k: Kit, x0: number, x1: number, y = 0.125, w = 0.25, p: Paint = BLACK) => k.box((x0 + x1) / 2, y, 0, x1 - x0, 0.022, w, p, 0.004);
const frame = (k: Kit, x0: number, x1: number, y = 0.055) => k.box((x0 + x1) / 2, y, 0, x1 - x0, 0.075, 0.13, BLACK, 0.004);
const pistons = (k: Kit, x: number, y = 0.075, p: Paint = BLACK) => { for (const s of [-1, 1]) k.at(x - 0.05, y, s * 0.115, () => k.lathe(0, 0, 0, [[0, 0], [0.028, 0], [0.03, 0.01], [0.03, 0.085], [0.028, 0.095], [0, 0.095]], p, 10), 0, 0, -90); };
const tanks = (k: Kit, x: number, y: number, w: number, h: number, p: Paint) => { for (const s of [-1, 1]) { k.box(x, y, s * 0.1, w, h, 0.05, p, 0.01); k.box(x, y + h * 0.18, s * 0.127, w * 0.82, h * 0.6, 0.003, CREAM, 0); k.box(x, y + h * 0.23, s * 0.129, w * 0.76, h * 0.5, 0.003, p, 0); } };

const make = (fn: (k: Kit) => void): BufferGeometry => { const k = new Kit(); fn(k); return k.geometry(); };

export const ENGINE_MODELS: Record<string, EngineModel> = {
  dot: { length: 0.8, wheels: [[-0.12, 0.065], [0.1, 0.065]], rod: [-0.12, 0.1], chimney: [0.24, 0.45], body: make((k) => {
    frame(k, -0.35, 0.35); board(k, -0.36, 0.36); barrel(k, -0.08, 0.2, 0.245, 0.095, PAINT('#d8433b')); smokebox(k, 0.2, 0.245, 0.097); chimney(k, 0.25, 0.32, 0.15, 0.03); dome(k, 0.07, 0.32, 0.035, 0.075);
    tanks(k, 0.05, 0.147, 0.24, 0.13, PAINT('#d8433b')); cab(k, -0.2, 0.147, 0.2, 0.28, PAINT('#d8433b')); k.box(-0.33, 0.147, 0, 0.07, 0.13, 0.22, PAINT('#d8433b'), 0.008); k.blob(-0.33, 0.27, 0, 0.035, { c: '#1c1c20', rough: 0.9 }, 3, 0.3, 5); buffers(k, 0.36); buffers(k, -0.36); lamp(k, 0.35, 0.185); pistons(k, 0.27); k.rod([0.03, 0.33, 0], [0.03, 0.39, 0], 0.008, BRASS);
  }) },
  badger: { length: 0.8, wheels: [[-0.2, 0.055], [-0.04, 0.055], [0.12, 0.055]], rod: [-0.2, 0.12], chimney: [0.24, 0.47], body: make((k) => {
    frame(k, -0.36, 0.36); board(k, -0.37, 0.37, 0.118, 0.27); barrel(k, -0.1, 0.2, 0.25, 0.108, PAINT('#3c6e4f')); smokebox(k, 0.2, 0.25, 0.112, 0.12); chimney(k, 0.25, 0.34, 0.14, 0.036, COPPER, 1.5); dome(k, 0.1, 0.345, 0.045, 0.07, COPPER); k.box(0, 0.345, 0, 0.07, 0.05, 0.09, PAINT('#3c6e4f'), 0.012);
    for (const s of [-1, 1]) k.at(0.03, 0.2, s * 0.125, () => k.lathe(0, 0, 0, [[0, 0], [0.055, 0], [0.06, 0.02], [0.06, 0.2], [0.055, 0.22], [0, 0.22]], PAINT('#3c6e4f'), 12), 0, 0, -90, [1, 1, 0.55]);
    cab(k, -0.23, 0.14, 0.22, 0.29, PAINT('#3c6e4f'), { c: '#d8c79a', rough: 0.5 }); buffers(k, 0.37); buffers(k, -0.37); lamp(k, 0.355, 0.31); pistons(k, 0.27); k.box(-0.35, 0.14, 0, 0.03, 0.12, 0.2, PAINT('#3c6e4f'), 0.006);
  }) },
  bee: { length: 0.8, wheels: [[-0.24, 0.045], [0.24, 0.045]], rod: null, chimney: null, body: make((k) => {
    k.box(0, 0.05, 0, 0.6, 0.06, 0.14, BLACK, 0.01); k.box(0, 0.1, 0, 0.74, 0.11, 0.26, PAINT('#eeb52b'), 0.03); k.box(0, 0.2, 0, 0.71, 0.1, 0.245, GLASS, 0.02);
    for (const x of [-0.3, -0.18, -0.06, 0.06, 0.18, 0.3]) for (const s of [-1, 1]) k.box(x, 0.2, s * 0.122, 0.018, 0.1, 0.008, CREAM, 0.002);
    for (const x of [-0.24, -0.12, 0, 0.12, 0.24]) for (const s of [-1, 1]) k.box(x, 0.212, s * 0.121, 0.085, 0.07, 0.006, LIT, 0.002);
    arch(k, 0, 0.292, 0.75, 0.27, 0.045, CREAM); k.box(0, 0.342, 0, 0.3, 0.02, 0.12, { c: '#c9c2ae', rough: 0.5 }, 0.006); k.box(0, 0.145, 0, 0.745, 0.016, 0.268, { c: '#2b2622', rough: 0.4 }, 0.002);
    for (const e of [-1, 1]) { k.at(0, 0, 0, () => { lamp(k, 0.375, 0.15, 0.075, 0.018); lamp(k, 0.375, 0.15, -0.075, 0.018); }, 0, e > 0 ? 0 : 180); }
  }) },
  plum: { length: 0.8, wheels: [[-0.2, 0.07], [-0.03, 0.07], [0.14, 0.07], [0.3, 0.036]], rod: [-0.2, 0.14], chimney: [0.27, 0.47], body: make((k) => {
    frame(k, -0.36, 0.38); board(k, -0.37, 0.38, 0.14, 0.26, PAINT('#7a3f7e')); barrel(k, -0.14, 0.22, 0.265, 0.1, PAINT('#7a3f7e'), 4); smokebox(k, 0.22, 0.265, 0.102); chimney(k, 0.275, 0.345, 0.135, 0.032); dome(k, 0.06, 0.345, 0.04, 0.085); k.lathe(-0.06, 0.35, 0, [[0.022, 0], [0.014, 0.05], [0, 0.055]], BRASS, 8);
    for (const s of [-1, 1]) for (const x of [-0.2, -0.03, 0.14]) k.at(x, 0.158, s * 0.11, () => k.slab(0, 0.035, [[-0.07, 0], [0.07, 0], [0.058, 0.022], [0.034, 0.036], [0, 0.042], [-0.034, 0.036], [-0.058, 0.022]], PAINT('#7a3f7e')));
    cab(k, -0.24, 0.16, 0.17, 0.28, PAINT('#7a3f7e')); k.box(-0.35, 0.16, 0, 0.05, 0.12, 0.23, PAINT('#7a3f7e'), 0.008); buffers(k, 0.385); buffers(k, -0.37); lamp(k, 0.36, 0.2); pistons(k, 0.28);
  }) },
  swift: { length: 0.8, wheels: [[-0.17, 0.09], [0.05, 0.09], [0.22, 0.038], [0.32, 0.038]], rod: [-0.17, 0.05], chimney: [0.29, 0.46], body: make((k) => {
    frame(k, -0.36, 0.38); board(k, -0.37, 0.39, 0.15, 0.25, PAINT('#2f6fb2')); barrel(k, -0.14, 0.24, 0.27, 0.085, PAINT('#2f6fb2'), 4); smokebox(k, 0.24, 0.27, 0.087); chimney(k, 0.295, 0.335, 0.13, 0.026); dome(k, 0.08, 0.335, 0.034, 0.085);
    for (const s of [-1, 1]) for (const x of [-0.17, 0.05]) k.at(x, 0.168, s * 0.108, () => k.slab(0, 0.035, [[-0.09, 0], [0.09, 0], [0.078, 0.028], [0.05, 0.047], [0, 0.056], [-0.05, 0.047], [-0.078, 0.028]], PAINT('#2f6fb2')));
    cab(k, -0.24, 0.17, 0.16, 0.26, PAINT('#2f6fb2')); k.box(-0.345, 0.17, 0, 0.05, 0.1, 0.22, PAINT('#2f6fb2'), 0.008); k.box(0.02, 0.158, 0, 0.7, 0.008, 0.256, CREAM, 0); buffers(k, 0.385); buffers(k, -0.37); lamp(k, 0.375, 0.21); pistons(k, 0.27);
  }) },
  ox: { length: 0.8, wheels: [[-0.27, 0.06], [-0.13, 0.06], [0.01, 0.06], [0.15, 0.06], [0.31, 0.036]], rod: [-0.27, 0.15], chimney: [0.27, 0.48], body: make((k) => {
    frame(k, -0.37, 0.38, 0.045); board(k, -0.38, 0.39, 0.13, 0.28); barrel(k, -0.17, 0.21, 0.275, 0.125, { c: '#3a3d45', rough: 0.4, metal: 0.3, tint: 1 }, 4); smokebox(k, 0.21, 0.275, 0.128, 0.13); chimney(k, 0.275, 0.385, 0.1, 0.042); dome(k, 0.11, 0.38, 0.05, 0.075); k.box(-0.02, 0.385, 0, 0.1, 0.045, 0.1, BLACK, 0.012); k.at(0.18, 0.36, 0, () => k.lathe(0, 0, 0, [[0, -0.09], [0.035, -0.09], [0.035, 0.09], [0, 0.09]], BRASS, 10), 90);
    cab(k, -0.275, 0.15, 0.19, 0.3, { c: '#3a3d45', rough: 0.4, metal: 0.2, tint: 1 }, RED); buffers(k, 0.395); buffers(k, -0.385); lamp(k, 0.375, 0.275, 0, 0.026); pistons(k, 0.29, 0.085, RED); k.box(0.36, 0.13, 0, 0.05, 0.03, 0.24, RED, 0.006);
  }) },
  kettle: { length: 0.8, wheels: [[-0.27, 0.05], [-0.15, 0.05], [0.15, 0.05], [0.27, 0.05]], rod: null, chimney: [0.22, 0.52], body: make((k) => {
    k.box(0, 0.08, 0, 0.74, 0.04, 0.24, BLACK, 0.006); k.rod([-0.3, 0.075, 0.13], [0.3, 0.075, 0.13], 0.014, COPPER); k.rod([-0.3, 0.075, -0.13], [0.3, 0.075, -0.13], 0.014, COPPER); for (const s of [-1, 1]) for (const x of [-0.27, -0.15, 0.15, 0.27]) k.at(x, 0.075, s * 0.125, () => k.cyl(0, 0, 0, 0.03, 0.03, COPPER, 10), 90);
    // An upright boiler, like a kettle on a trolley.
    k.lathe(0.2, 0.12, 0, [[0.11, 0], [0.125, 0.02], [0.125, 0.2], [0.11, 0.25], [0.06, 0.29], [0, 0.3]], { c: '#c9743f', rough: 0.26, metal: 0.8 }, 18); for (const h of [0.05, 0.13, 0.21]) k.torus(0.2, 0.12 + h, 0, 0.126, 0.005, BRASS, 18, 4); chimney(k, 0.2, 0.4, 0.14, 0.036, BRASS, 1.5); k.rod([0.3, 0.3, 0], [0.36, 0.38, 0], 0.012, BRASS);
    for (const s of [-1, 1]) k.box(0.06, 0.12, s * 0.09, 0.06, 0.16, 0.05, IRON, 0.008);
    cab(k, -0.16, 0.12, 0.34, 0.31, PAINT('#2f8f86')); k.box(-0.355, 0.12, 0, 0.03, 0.13, 0.22, PAINT('#2f8f86'), 0.006); buffers(k, 0.375, 0.095); buffers(k, -0.375, 0.095); lamp(k, 0.355, 0.17);
  }) },
  lark: { length: 0.8, wheels: [[-0.2, 0.085], [-0.02, 0.085], [0.16, 0.085], [0.31, 0.036]], rod: [-0.2, 0.16], chimney: [0.24, 0.42], body: make((k) => {
    const S: Paint = { c: '#c9d2da', rough: 0.2, metal: 0.6, tint: 0.6 };
    k.box(0, 0.06, 0, 0.7, 0.07, 0.14, BLACK, 0.006); k.box(-0.02, 0.125, 0, 0.72, 0.05, 0.262, S, 0.012);
    k.at(-0.15, 0.255, 0, () => k.lathe(0, 0, 0, [[0, 0], [0.112, 0], [0.116, 0.02], [0.116, 0.36], [0.1, 0.44], [0.066, 0.505], [0.03, 0.535], [0, 0.545]], S, 18), 0, 0, -90); k.at(-0.15, 0.255, 0, () => { for (const x of [0.06, 0.18, 0.3]) k.lathe(0, x, 0, [[0.116, 0], [0.119, 0.003], [0.119, 0.02], [0.116, 0.023]], { c: '#2c62a8', rough: 0.3 }, 18); }, 0, 0, -90);
    k.box(0.22, 0.355, 0, 0.12, 0.035, 0.07, BLACK, 0.012); k.box(-0.02, 0.146, 0, 0.725, 0.012, 0.266, { c: '#2c62a8', rough: 0.3 }, 0.002); cab(k, -0.25, 0.17, 0.2, 0.25, S, { c: '#2c62a8', rough: 0.35 }); lamp(k, 0.392, 0.27, 0, 0.024); buffers(k, 0.375, 0.09); buffers(k, -0.375, 0.09);
  }) },
  twins: { length: 0.8, wheels: [[-0.32, 0.055], [-0.2, 0.055], [-0.08, 0.055], [0.08, 0.055], [0.2, 0.055], [0.32, 0.055]], rod: [-0.32, -0.08], chimney: [0.32, 0.45], body: make((k) => {
    const G = PAINT('#b5562c'); k.box(0, 0.05, 0, 0.74, 0.07, 0.13, BLACK, 0.006); board(k, -0.385, 0.385, 0.12, 0.28);
    for (const e of [0, 180]) k.at(0, 0, 0, () => { barrel(k, 0.08, 0.27, 0.255, 0.108, G, 2); smokebox(k, 0.27, 0.255, 0.11, 0.09); chimney(k, 0.315, 0.35, 0.11, 0.032); dome(k, 0.17, 0.35, 0.038, 0.06); lamp(k, 0.38, 0.19); buffers(k, 0.39); pistons(k, 0.3); k.box(0.17, 0.142, 0.11, 0.2, 0.1, 0.04, G, 0.008); k.box(0.17, 0.142, -0.11, 0.2, 0.1, 0.04, G, 0.008); }, 0, e);
    cab(k, 0, 0.14, 0.2, 0.31, G);
  }) },
  glow: { length: 0.8, wheels: [[-0.26, 0.05], [-0.14, 0.05], [0.14, 0.05], [0.26, 0.05]], rod: null, chimney: null, body: make((k) => {
    const G = PAINT('#1f9e92'); k.box(0, 0.05, 0, 0.7, 0.06, 0.15, BLACK, 0.008); k.box(0, 0.105, 0, 0.77, 0.16, 0.262, G, 0.045); k.box(0, 0.255, 0, 0.36, 0.1, 0.24, GLASS, 0.02); arch(k, 0, 0.342, 0.42, 0.26, 0.04, CREAM); for (const s of [-1, 1]) { k.box(0, 0.16, s * 0.131, 0.7, 0.03, 0.004, CREAM, 0); k.box(s * 0.29, 0.262, 0, 0.13, 0.05, 0.18, IRON, 0.015); for (const x of [-0.12, 0, 0.12]) k.box(x, 0.27, s * 0.119, 0.09, 0.065, 0.006, LIT, 0.002); }
    for (const e of [0, 180]) k.at(0, 0, 0, () => { lamp(k, 0.385, 0.17, 0.07, 0.022); lamp(k, 0.385, 0.17, -0.07, 0.022); buffers(k, 0.375, 0.09); }, 0, e);
  }) },
  comet: { length: 0.8, wheels: [[-0.26, 0.055], [-0.12, 0.055], [0.04, 0.055], [0.18, 0.055]], rod: null, chimney: [0.05, 0.4], body: make((k) => {
    const B = PAINT('#254f9e'); k.box(-0.02, 0.045, 0, 0.7, 0.06, 0.16, BLACK, 0.008);
    k.at(-0.385, 0.085, 0, () => k.lathe(0, 0, 0, [[0, 0], [0.13, 0], [0.135, 0.02], [0.135, 0.46], [0.128, 0.56], [0.1, 0.66], [0.06, 0.74], [0.02, 0.775], [0, 0.78]], B, 20), 0, 0, -90, [1, 1, 1]); k.box(-0.06, 0.06, 0, 0.62, 0.1, 0.262, B, 0.02);
    k.box(-0.06, 0.105, 0, 0.62, 0.03, 0.268, CREAM, 0.002);
    k.box(-0.26, 0.16, 0, 0.2, 0.13, 0.25, B, 0.03); k.box(-0.2, 0.235, 0, 0.13, 0.05, 0.255, GLASS, 0.012); arch(k, -0.26, 0.28, 0.23, 0.25, 0.04, { c: '#f3e7c8', rough: 0.35 }); k.box(0.06, 0.205, 0, 0.12, 0.03, 0.06, BLACK, 0.01); lamp(k, 0.375, 0.1, 0, 0.022); buffers(k, -0.385, 0.09);
  }) },
  mossy: { length: 0.8, wheels: [[-0.2, 0.07], [0.0, 0.07], [0.2, 0.05]], rod: [-0.2, 0], chimney: [0.26, 0.52], body: make((k) => {
    const G = PAINT('#6d7f3b'); frame(k, -0.36, 0.36); board(k, -0.37, 0.37, 0.14, 0.25); barrel(k, -0.1, 0.21, 0.255, 0.092, G); smokebox(k, 0.21, 0.255, 0.094); k.lathe(0.26, 0.33, 0, [[0.03, 0], [0.026, 0.08], [0.065, 0.16], [0.065, 0.18], [0.03, 0.2], [0, 0.2]], BLACK, 12); dome(k, 0.06, 0.33, 0.045, 0.1); cab(k, -0.23, 0.16, 0.2, 0.27, G, { c: '#7d5a37', rough: 0.7 }); k.blob(-0.2, 0.47, 0.05, 0.035, { c: '#5f8a3a', rough: 0.98 }, 4, 0.3, 5); k.blob(0.1, 0.35, -0.05, 0.02, { c: '#5f8a3a', rough: 0.98 }, 7, 0.3, 5); buffers(k, 0.37); buffers(k, -0.37); lamp(k, 0.36, 0.2); pistons(k, 0.27);
  }) },
};

/** One spoked wheel standing in the x,y plane, 1 unit in radius. */
export const wheelModel = (): BufferGeometry => make((k) => {
  k.at(0, 0, 0, () => { k.torus(0, 0, 0, 0.86, 0.14, { c: '#b9bec6', rough: 0.3, metal: 0.8 }, 16, 5); k.cyl(0, -0.12, 0, 0.24, 0.24, { c: '#c2382f', rough: 0.4 }, 8); }, 90);
  for (let i = 0; i < 4; i++) k.at(0, 0, 0, () => k.box(0, -0.8, 0, 0.11, 1.6, 0.1, { c: '#c2382f', rough: 0.4 }, 0), 0, 0, i * 45);
  k.box(0.42, -0.1, 0.12, 0.2, 0.2, 0.2, { c: '#8d939c', rough: 0.3, metal: 0.8 }, 0.02);
});
export const rodModel = (): BufferGeometry => make((k) => { k.box(0, -0.011, 0, 1, 0.022, 0.012, { c: '#aeb4bd', rough: 0.3, metal: 0.8 }, 0.002); });

const wheels = (k: Kit, xs: number[]) => { for (const x of xs) for (const s of [-1, 1]) k.at(x, 0.038, s * 0.082, () => k.cyl(0, -0.012, 0, 0.038, 0.024, IRON, 10), 90); };
const under = (k: Kit, l = 0.47) => { k.box(0, 0.045, 0, l, 0.04, 0.15, BLACK, 0.004); for (const s of [-1, 1]) k.at(0, 0, 0, () => k.box(s * (l / 2 + 0.012), 0.062, 0, 0.026, 0.02, 0.03, IRON, 0.003)); };
/** Carriages, 0.52 from coupling to coupling. */
export const CAR_MODELS: Record<string, BufferGeometry> = {
  van: make((k) => { under(k); wheels(k, [-0.15, 0.15]); k.box(0, 0.085, 0, 0.47, 0.19, 0.24, PAINT('#a8643a'), 0.008); for (const s of [-1, 1]) { k.box(0, 0.095, s * 0.121, 0.15, 0.165, 0.006, CREAM, 0.002); k.rod([-0.06, 0.11, s * 0.126], [0.06, 0.245, s * 0.126], 0.006, PAINT('#a8643a'), 4); for (const x of [-0.17, 0.17]) k.box(x, 0.085, s * 0.121, 0.012, 0.19, 0.008, PAINT('#7c4526'), 0.002); } arch(k, 0, 0.27, 0.5, 0.265, 0.035, { c: '#8c8f93', rough: 0.55 }); }),
  cool: make((k) => { under(k); wheels(k, [-0.15, 0.15]); k.box(0, 0.085, 0, 0.47, 0.19, 0.24, { c: '#eef2ee', rough: 0.4 }, 0.02); for (const s of [-1, 1]) { k.box(0, 0.12, s * 0.1215, 0.472, 0.035, 0.004, PAINT('#3f97b8'), 0); k.box(0, 0.095, s * 0.123, 0.12, 0.15, 0.006, { c: '#dfe6e2', rough: 0.4 }, 0.002); k.box(0.045, 0.165, s * 0.128, 0.014, 0.03, 0.006, BRASS, 0.001); } arch(k, 0, 0.27, 0.49, 0.262, 0.036, PAINT('#3f97b8')); for (const x of [-0.15, 0.15]) k.cyl(x, 0.312, 0, 0.035, 0.025, { c: '#dfe6e2', rough: 0.4 }, 10); }),
  open: make((k) => { under(k); wheels(k, [-0.15, 0.15]); k.box(0, 0.08, 0, 0.47, 0.02, 0.24, { c: '#6b4a2e', rough: 0.8 }, 0.003); for (const s of [-1, 1]) { k.box(0, 0.09, s * 0.115, 0.47, 0.115, 0.014, PAINT('#7d8288'), 0.004); k.box(s * 0.229, 0.09, 0, 0.014, 0.115, 0.23, PAINT('#7d8288'), 0.004); for (const x of [-0.15, 0, 0.15]) k.box(x, 0.085, s * 0.124, 0.014, 0.12, 0.008, BLACK, 0.002); } }),
  big: make((k) => { under(k, 0.49); wheels(k, [-0.18, -0.1, 0.1, 0.18]); k.box(0, 0.08, 0, 0.49, 0.02, 0.26, { c: '#4b4f58', rough: 0.6 }, 0.003); for (const s of [-1, 1]) { k.box(0, 0.09, s * 0.126, 0.49, 0.185, 0.014, PAINT('#5d6470'), 0.004); k.box(s * 0.239, 0.09, 0, 0.014, 0.185, 0.25, PAINT('#5d6470'), 0.004); k.box(0, 0.262, s * 0.128, 0.5, 0.02, 0.024, { c: '#d9a43a', rough: 0.45 }, 0.003); for (const x of [-0.2, -0.1, 0, 0.1, 0.2]) k.box(x, 0.085, s * 0.136, 0.014, 0.18, 0.01, { c: '#41464f', rough: 0.6 }, 0.002); } }),
  long: make((k) => { under(k, 0.49); wheels(k, [-0.18, -0.1, 0.1, 0.18]); k.box(0, 0.085, 0, 0.49, 0.195, 0.255, PAINT('#8a4a34'), 0.008); for (const s of [-1, 1]) { for (const x of [-0.12, 0.12]) { k.box(x, 0.093, s * 0.1285, 0.12, 0.172, 0.006, CREAM, 0.002); k.rod([x - 0.05, 0.1, s * 0.133], [x + 0.05, 0.255, s * 0.133], 0.006, PAINT('#8a4a34'), 4); } for (const x of [-0.235, 0, 0.235]) k.box(x, 0.085, s * 0.129, 0.014, 0.195, 0.008, PAINT('#66331f'), 0.002); } arch(k, 0, 0.275, 0.52, 0.28, 0.04, { c: '#70757c', rough: 0.5 }); for (const x of [-0.14, 0, 0.14]) k.box(x, 0.316, 0, 0.05, 0.014, 0.05, { c: '#5c6168', rough: 0.5 }, 0.004); }),
  chill: make((k) => { under(k, 0.49); wheels(k, [-0.18, -0.1, 0.1, 0.18]); k.box(0, 0.085, 0, 0.49, 0.195, 0.255, { c: '#f4f7f4', rough: 0.35 }, 0.022); for (const s of [-1, 1]) { k.box(0, 0.105, s * 0.129, 0.492, 0.022, 0.004, PAINT('#2f7f9c'), 0); k.box(0, 0.24, s * 0.129, 0.492, 0.022, 0.004, PAINT('#2f7f9c'), 0); k.box(0, 0.13, s * 0.131, 0.11, 0.108, 0.006, { c: '#dfe8e6', rough: 0.35 }, 0.002); k.box(0.04, 0.178, s * 0.136, 0.014, 0.03, 0.006, BRASS, 0.001); for (const x of [-0.16, 0.16]) for (const a of [0, 60, 120]) k.at(x, 0.184, s * 0.1305, () => k.box(0, -0.038, 0, 0.007, 0.076, 0.003, { c: '#7fc3d8', rough: 0.4 }, 0), 0, 0, a); } arch(k, 0, 0.275, 0.52, 0.28, 0.04, PAINT('#2f7f9c')); for (const x of [-0.17, 0.17]) { k.box(x, 0.312, 0, 0.1, 0.022, 0.11, { c: '#e9efec', rough: 0.4 }, 0.006); k.cyl(x, 0.334, 0, 0.03, 0.008, { c: '#7fc3d8', rough: 0.4 }, 12); } }),
  sleeper: make((k) => { under(k, 0.49); wheels(k, [-0.18, -0.1, 0.1, 0.18]); k.box(0, 0.085, 0, 0.49, 0.175, 0.25, PAINT('#33477e'), 0.01); for (const s of [-1, 1]) { k.box(0, 0.205, s * 0.1255, 0.486, 0.01, 0.004, { c: '#e2b04a', rough: 0.3, metal: 0.6 }, 0); k.box(0, 0.13, s * 0.1255, 0.486, 0.01, 0.004, { c: '#e2b04a', rough: 0.3, metal: 0.6 }, 0); for (const x of [-0.16, -0.055, 0.05, 0.155]) { k.box(x, 0.146, s * 0.124, 0.06, 0.05, 0.006, LIT, 0.002); k.box(x + 0.02, 0.147, s * 0.127, 0.018, 0.048, 0.003, CREAM, 0.001); } } arch(k, 0, 0.254, 0.51, 0.265, 0.042, { c: '#dfe3ea', rough: 0.45 }); }),
  diner: make((k) => { under(k); wheels(k, [-0.18, -0.1, 0.1, 0.18]); k.box(0, 0.085, 0, 0.49, 0.1, 0.25, PAINT('#2f6b4d'), 0.01); k.box(0, 0.18, 0, 0.48, 0.08, 0.235, CREAM, 0.004); for (const s of [-1, 1]) { for (const x of [-0.12, 0.05, 0.18]) k.box(x, 0.19, s * 0.118, 0.1, 0.062, 0.006, LIT, 0.002); k.box(0, 0.12, s * 0.126, 0.46, 0.014, 0.004, { c: '#e2b04a', rough: 0.3, metal: 0.6 }, 0); } arch(k, 0, 0.254, 0.51, 0.265, 0.042, { c: '#e8dcc0', rough: 0.45 }); k.cyl(-0.14, 0.29, 0.03, 0.018, 0.06, { c: '#6a7077', rough: 0.5 }, 8); for (const x of [0.02, 0.16]) k.box(x, 0.3, 0, 0.05, 0.016, 0.06, { c: '#6a7077', rough: 0.5 }, 0.004); }),
  coach: make((k) => { under(k); wheels(k, [-0.18, -0.1, 0.1, 0.18]); k.box(0, 0.085, 0, 0.49, 0.1, 0.25, PAINT('#b3363a'), 0.01); k.box(0, 0.18, 0, 0.48, 0.08, 0.235, CREAM, 0.004); for (const s of [-1, 1]) for (const x of [-0.18, -0.09, 0, 0.09, 0.18]) k.box(x, 0.19, s * 0.118, 0.062, 0.06, 0.006, LIT, 0.002); arch(k, 0, 0.254, 0.51, 0.265, 0.042, { c: '#7f868e', rough: 0.45 }); for (const x of [-0.12, 0.12]) k.box(x, 0.3, 0, 0.05, 0.016, 0.06, { c: '#6a7077', rough: 0.5 }, 0.004); }),
  mail: make((k) => { under(k); wheels(k, [-0.15, 0.15]); k.box(0, 0.085, 0, 0.48, 0.18, 0.245, PAINT('#c2382f'), 0.01); k.box(0, 0.2, 0, 0.484, 0.018, 0.25, CREAM, 0.002); for (const s of [-1, 1]) { k.box(-0.1, 0.1, s * 0.1235, 0.13, 0.135, 0.006, { c: '#8f2620', rough: 0.4 }, 0.002); k.slab(s * 0.1245, 0.005, [[0.04, 0.115], [0.17, 0.115], [0.17, 0.185], [0.04, 0.185]], CREAM); k.rod([0.045, 0.18, s * 0.128], [0.105, 0.148, s * 0.128], 0.004, RED, 4); k.rod([0.165, 0.18, s * 0.128], [0.105, 0.148, s * 0.128], 0.004, RED, 4); } arch(k, 0, 0.262, 0.505, 0.265, 0.035, { c: '#3a3d45', rough: 0.5 }); }),
};
/** What lies in an open wagon. Tinted with the color of the goods. */
export const LOADS: Record<string, BufferGeometry> = {
  heap: make((k) => { const p: Paint = { c: '#ffffff', rough: 0.97, tint: 1 }; k.at(0, 0.15, 0, () => { k.blob(-0.09, 0, 0, 0.125, p, 2, 0.22, 7, 0.75); k.blob(0.08, 0.01, 0.01, 0.13, p, 5, 0.22, 7, 0.75); }, 0, 0, 0, [1, 0.72, 0.78]); }),
  logs: make((k) => { const b: Paint = { c: '#8a6440', rough: 0.9 }; for (const [y, z] of [[0.13, -0.07], [0.13, 0], [0.13, 0.07], [0.19, -0.035], [0.19, 0.035]]) { k.rod([-0.22, y, z], [0.22, y, z], 0.034, b, 8); for (const s of [-1, 1]) k.at(s * 0.221, y, z, () => k.cyl(0, 0, 0, 0.028, 0.004, { c: '#dcb780', rough: 0.8 }, 8), 0, 0, s > 0 ? -90 : 90); } }),
  stack: make((k) => { const p: Paint = { c: '#ffffff', rough: 0.75, tint: 1 }; for (let i = 0; i < 3; i++) for (const x of [-0.15, 0, 0.15]) k.box(x, 0.105 + i * 0.045, (i % 2) * 0.008, 0.138, 0.04, 0.19 - i * 0.012, p, 0.005); }),
};
const caps = new Map<string, [number, number]>();
/** Where a hat sits on an engine: the top of the cab roof. */
export function hatSpot(id: string): [number, number] {
  let c = caps.get(id); if (!c) { const p = ENGINE_MODELS[id].body.getAttribute('position').array; let y = 0; const x = id === 'bee' || id === 'glow' || id === 'comet' ? 0.1 : -0.2; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] - x) < 0.09 && Math.abs(p[i + 2]) < 0.05) y = Math.max(y, p[i + 1]); caps.set(id, (c = [x, y - 0.004])); } return c;
}
/** The plough that goes on the front, just ahead of the buffers. */
export const PLOUGH = make((k) => { for (const s of [-1, 1]) k.at(0.415, 0.03, 0, () => { k.at(0, 0, 0, () => k.box(-0.02, 0, 0.075, 0.02, 0.13, 0.17, { c: '#c9382e', rough: 0.35 }, 0.004), 0, s * 38, -14); }, 0, 0, 0, [1, 1, s]); k.box(0.44, 0.02, 0, 0.02, 0.12, 0.03, { c: '#e9dcc0', rough: 0.4 }, 0.004); });
