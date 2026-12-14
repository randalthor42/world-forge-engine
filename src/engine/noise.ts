import type { Rng } from "./random";

/** A smooth 2D noise field returning values in roughly [-1, 1]. */
export interface Noise2D {
  sample(x: number, y: number): number;
}

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GRADIENTS = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/**
 * Seeded 2D simplex noise, written for this project from the published
 * algorithm (Perlin's simplex noise as described by Stefan Gustavson).
 */
export class SimplexNoise implements Noise2D {
  private readonly perm = new Uint8Array(512);

  constructor(rng: Rng) {
    const base = new Uint8Array(256);
    for (let i = 0; i < 256; i++) base[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = base[i]!;
      base[i] = base[j]!;
      base[j] = t;
    }
    for (let i = 0; i < 512; i++) this.perm[i] = base[i & 255]!;
  }

  sample(x: number, y: number): number {
    const perm = this.perm;
    const s = (x + y) * F2;
    const i = Math.floor(x + s);
    const j = Math.floor(y + s);
    const t = (i + j) * G2;
    const x0 = x - (i - t);
    const y0 = y - (j - t);
    const i1 = x0 > y0 ? 1 : 0;
    const j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;
    const ii = i & 255;
    const jj = j & 255;
    const n0 = SimplexNoise.corner(perm[ii + perm[jj]!]!, x0, y0);
    const n1 = SimplexNoise.corner(perm[ii + i1 + perm[jj + j1]!]!, x1, y1);
    const n2 = SimplexNoise.corner(perm[ii + 1 + perm[jj + 1]!]!, x2, y2);
    return 70 * (n0 + n1 + n2);
  }

  private static corner(gi: number, x: number, y: number): number {
    const t = 0.5 - x * x - y * y;
    if (t < 0) return 0;
    const g = GRADIENTS[gi & 7]!;
    const t2 = t * t;
    return t2 * t2 * (g[0] * x + g[1] * y);
  }
}

/**
 * Layered noise: `octaves` copies of another noise at doubling frequency,
 * each `persistence` times weaker. Wraps any Noise2D, so it adds detail to
 * whichever base noise it is given.
 */
export class FractalNoise implements Noise2D {
  constructor(
    private readonly base: Noise2D,
    private readonly octaves: number,
    private readonly persistence: number,
    private readonly frequency = 1,
  ) {}

  sample(x: number, y: number): number {
    let sum = 0;
    let amplitude = 1;
    let frequency = this.frequency;
    let total = 0;
    for (let o = 0; o < this.octaves; o++) {
      sum += amplitude * this.base.sample(x * frequency, y * frequency);
      total += amplitude;
      amplitude *= this.persistence;
      frequency *= 2;
    }
    return sum / total;
  }
}
