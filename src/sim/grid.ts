/** The lattice that all track is laid on. Eight directions, 0 = east and then clockwise on the map (y grows to the south). */
export const DX = [1, 1, 0, -1, -1, -1, 0, 1] as const;
export const DY = [0, 1, 1, 1, 0, -1, -1, -1] as const;
export const STEP = [1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2] as const;

const OFF = 4096, SPAN = 8192;
export const key = (x: number, y: number): number => (y + OFF) * SPAN + (x + OFF);
export const keyX = (k: number): number => (k % SPAN) - OFF;
export const keyY = (k: number): number => Math.floor(k / SPAN) - OFF;

/** How far apart two directions are, 0 to 4 eighths of a turn. */
export const turn = (a: number, b: number): number => { const d = Math.abs(a - b) & 7; return d > 4 ? 8 - d : d; };
export const opp = (d: number): number => (d + 4) & 7;

/** The direction of a single step. */
export function dirOf(dx: number, dy: number): number {
  const sx = Math.sign(dx), sy = Math.sign(dy);
  for (let d = 0; d < 8; d++) if (DX[d] === sx && DY[d] === sy) return d;
  return 0;
}
export const dist = (ax: number, ay: number, bx: number, by: number): number => Math.hypot(ax - bx, ay - by);
