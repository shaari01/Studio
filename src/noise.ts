// Tileable procedural noise used for brush tips and paper grains.
import { rng } from './util';

/** Periodic value noise on a lattice of `period` cells, sampled at (x,y) in cell units. */
export class TileNoise {
  private g: Float32Array;
  constructor(public period: number, seed: number) {
    const r = rng(seed);
    this.g = new Float32Array(period * period);
    for (let i = 0; i < this.g.length; i++) this.g[i] = r();
  }
  at(x: number, y: number) {
    const p = this.period;
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % p) + p) % p, y0 = ((yi % p) + p) % p;
    const x1 = (x0 + 1) % p, y1 = (y0 + 1) % p;
    const g = this.g;
    const a = g[y0 * p + x0], b = g[y0 * p + x1], c = g[y1 * p + x0], d = g[y1 * p + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
}

/** Fractal sum of tileable noise. u,v in 0..1 over the tile. */
export function fbm(layers: TileNoise[], u: number, v: number, gain = 0.5) {
  let amp = 1, sum = 0, norm = 0;
  for (const n of layers) {
    sum += n.at(u * n.period, v * n.period) * amp;
    norm += amp; amp *= gain;
  }
  return sum / norm;
}

export function octaves(base: number, count: number, seed: number) {
  const out: TileNoise[] = [];
  for (let i = 0; i < count; i++) out.push(new TileNoise(base << i, seed + i * 977));
  return out;
}

/** Tileable Worley (cellular) noise: distance to nearest feature point, 0..~1. */
export function cellular(size: number, cells: number, seed: number): Float32Array {
  const r = rng(seed);
  const pts: number[] = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) pts.push((i + r()) / cells, (j + r()) / cells);
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const ci = Math.floor(u * cells), cj = Math.floor(v * cells);
    let best = 9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      let ii = ci + di, jj = cj + dj, ox = 0, oy = 0;
      if (ii < 0) { ii += cells; ox = -1; } else if (ii >= cells) { ii -= cells; ox = 1; }
      if (jj < 0) { jj += cells; oy = -1; } else if (jj >= cells) { jj -= cells; oy = 1; }
      const k = (jj * cells + ii) * 2;
      const dx = pts[k] + ox - u, dy = pts[k + 1] + oy - v;
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    out[y * size + x] = Math.sqrt(best) * cells;
  }
  return out;
}
