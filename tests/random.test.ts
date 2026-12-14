import { describe, expect, it } from "vitest";
import { RandomStreams } from "../src/engine/random";
import { FractalNoise, SimplexNoise } from "../src/engine/noise";

const createRng = (seed: string, ...key: string[]) => new RandomStreams(seed).stream(...key);

const take = (rng: () => number, n: number) => Array.from({ length: n }, rng);

describe("random streams", () => {
  it("repeat exactly for the same seed and key", () => {
    expect(take(createRng("seed", "step", "height"), 50)).toEqual(take(createRng("seed", "step", "height"), 50));
  });

  it("differ between keys and between seeds", () => {
    const base = take(createRng("seed", "step", "height"), 20);
    expect(take(createRng("seed", "step", "moisture"), 20)).not.toEqual(base);
    expect(take(createRng("other", "step", "height"), 20)).not.toEqual(base);
  });

  it("stay in [0, 1)", () => {
    for (const v of take(createRng("range"), 10_000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("do not depend on how many numbers another stream drew", () => {
    const a = createRng("seed", "a");
    take(createRng("seed", "b"), 1_000);
    expect(take(a, 10)).toEqual(take(createRng("seed", "a"), 10));
  });
});

describe("noise", () => {
  it("is repeatable and bounded", () => {
    const n1 = new SimplexNoise(createRng("noise"));
    const n2 = new SimplexNoise(createRng("noise"));
    const layered = new FractalNoise(n1, 5, 0.5);
    for (let i = 0; i < 500; i++) {
      const x = i * 0.37;
      const y = i * 0.11;
      expect(n1.sample(x, y)).toBe(n2.sample(x, y));
      expect(Math.abs(n1.sample(x, y))).toBeLessThanOrEqual(1);
      expect(Math.abs(layered.sample(x, y))).toBeLessThanOrEqual(1);
    }
  });
});
