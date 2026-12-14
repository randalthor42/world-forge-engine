import { describe, expect, it } from "vitest";
import { roundDistance } from "../src/render/scale-bar";
import { KM_PER_CELL, WorldScale } from "../src/world/scale";
import { smallWorld } from "./helpers";

describe("world scale", () => {
  const scale = new WorldScale();

  it("makes one cell spacing equal to the size of a cell", () => {
    const { world } = smallWorld("scale", { cells: 2_000 });
    expect(scale.cellSpacing(world) * scale.kmPerUnit(world)).toBeCloseTo(KM_PER_CELL);
  });

  it("makes the world larger, not finer, when it has more cells", () => {
    const small = smallWorld("scale", { cells: 1_000 }).world;
    const large = smallWorld("scale", { cells: 4_000 }).world;
    const a = scale.sizeKm(small);
    const b = scale.sizeKm(large);
    expect(b.width / a.width).toBeCloseTo(Math.sqrt(large.mesh.length / small.mesh.length), 5);
  });
});

describe("scale bar distances", () => {
  it("picks the longest round distance that fits", () => {
    expect(roundDistance(173)).toBe(100);
    expect(roundDistance(260)).toBe(200);
    expect(roundDistance(7.3)).toBe(5);
    expect(roundDistance(1)).toBe(1);
    expect(roundDistance(0.04)).toBeCloseTo(0.02);
    expect(roundDistance(0)).toBe(0);
  });
});
