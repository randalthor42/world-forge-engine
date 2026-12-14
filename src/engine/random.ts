import Alea from "alea";

/** A seeded random source returning numbers in [0, 1). */
export type Rng = () => number;

/**
 * Create an independent random stream from the seed and a stream key.
 *
 * Every consumer asks for its own key (for example `"step", "height"`, or later
 * `"feature", "forest", "surface"`), so adding or removing one consumer never
 * shifts the numbers another one draws.
 */
export function createRng(seed: string, ...key: Array<string | number>): Rng {
  const prng = Alea(seed, ...key.map(String));
  return () => prng();
}

/** Integer in [min, max). */
export function randInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min));
}

/** Float in [min, max). */
export function randRange(rng: Rng, min: number, max: number): number {
  return min + rng() * (max - min);
}
