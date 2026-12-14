import { describe, expect, it } from "vitest";
import { createRng } from "../src/engine/random";
import { createNoise2D } from "../src/engine/noise";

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
    const n1 = createNoise2D(createRng("noise"));
    const n2 = createNoise2D(createRng("noise"));
    for (let i = 0; i < 500; i++) {
      const x = i * 0.37;
      const y = i * 0.11;
      expect(n1(x, y)).toBe(n2(x, y));
      expect(Math.abs(n1(x, y))).toBeLessThanOrEqual(1);
    }
  });
});
