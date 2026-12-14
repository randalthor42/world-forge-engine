import { describe, expect, it } from "vitest";
import { BoundaryTracer } from "../src/render/boundary-tracer";
import { buildCellBuffers, NO_CORNER } from "../src/render/buffers";
import { CellColourer } from "../src/render/cell-colourer";
import { CoastlineBuilder } from "../src/render/coastline-builder";
import { DEFAULT_INK, type MapStyle, StyleRegistry, TerrainStyle } from "../src/render/map-style";
import { PaintedStyle } from "../src/render/painted-style";
import type { World } from "../src/world/types";
import { smallWorld } from "./helpers";

const { world, polygons } = smallWorld("fantasy", { cells: 2_000 });
const isLand = (w: World) => (id: number) => w.layers.surface[id]!.height >= w.seaLevel;

describe("boundary tracer", () => {
  const tracer = new BoundaryTracer(world.mesh, polygons);
  const lines = tracer.trace(isLand(world));

  it("joins every land-to-water edge into closed loops (the map edge is always sea)", () => {
    let pairs = 0;
    for (const cell of world.mesh) {
      if (!isLand(world)(cell.id)) continue;
      pairs += cell.neighbours.filter((nb) => !isLand(world)(nb)).length;
    }
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.closed)).toBe(true);
    /** A closed loop of k points has k edges, so the points add up to the number of coast edges. */
    expect(lines.reduce((sum, l) => sum + l.points.length / 2, 0)).toBe(pairs);
  });

  it("gives an empty result when nothing or everything is inside", () => {
    expect(tracer.trace(() => false)).toEqual([]);
    expect(tracer.trace(() => true)).toEqual([]);
  });

  it("smooths a loop into more points that stay inside the original shape", () => {
    const square = { points: [0, 0, 10, 0, 10, 10, 0, 10], closed: true };
    const smooth = BoundaryTracer.smooth(square, 3);
    expect(smooth.closed).toBe(true);
    expect(smooth.points.length).toBeGreaterThan(square.points.length);
    for (const v of smooth.points) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(10);
    }
  });

  it("keeps the ends of an open line in place", () => {
    const open = { points: [0, 0, 5, 5, 10, 0, 15, 5], closed: false };
    const smooth = BoundaryTracer.smooth(open, 2).points;
    expect(smooth.slice(0, 2)).toEqual([0, 0]);
    expect(smooth.slice(-2)).toEqual([15, 5]);
  });
});

describe("coastline builder", () => {
  it("traces the coast and one set of lines per depth ring", () => {
    const lines = new CoastlineBuilder([1, 4]).build(world, polygons);
    expect(lines.coast.length).toBeGreaterThan(0);
    expect(lines.rings).toHaveLength(2);
    for (const ring of lines.rings) expect(ring.length).toBeGreaterThan(0);
  });
});

describe("cell colourer", () => {
  const buffers = buildCellBuffers(world.mesh, polygons);
  const colourer = new CellColourer();
  const colourAt = (colours: Float32Array, v: number) => Array.from(colours.subarray(v * 3, v * 3 + 3));

  it("shares corners between neighbouring cells and leaves centres out", () => {
    expect(buffers.cornerCount).toBeLessThan(polygons.offsets[world.mesh.length]!);
    for (let i = 0; i < 50; i++) expect(buffers.corners[buffers.vertexOffsets[i]!]).toBe(NO_CORNER);
  });

  it("gives cells of the same kind one colour at a shared corner, and keeps land and water apart", () => {
    const colours = colourer.colour(world, "surface", PaintedStyle.parchment(), buffers);
    const byCorner = new Map<number, Array<{ water: boolean; rgb: number[] }>>();
    for (let i = 0; i < world.mesh.length; i++) {
      const water = !isLand(world)(i);
      for (let v = buffers.vertexOffsets[i]! + 1; v < buffers.vertexOffsets[i + 1]!; v++) {
        const list = byCorner.get(buffers.corners[v]!) ?? [];
        list.push({ water, rgb: colourAt(colours, v) });
        byCorner.set(buffers.corners[v]!, list);
      }
    }
    let coastCorners = 0;
    for (const list of byCorner.values()) {
      for (const kind of [true, false]) {
        const same = list.filter((e) => e.water === kind);
        for (const e of same) expect(e.rgb).toEqual(same[0]!.rgb);
      }
      const land = list.find((e) => !e.water);
      const water = list.find((e) => e.water);
      if (land && water) {
        coastCorners++;
        expect(land.rgb).not.toEqual(water.rgb);
      }
    }
    expect(coastCorners).toBeGreaterThan(0);
  });

  it("paints flat cells when the style has no look", () => {
    const colours = colourer.colour(world, "surface", new TerrainStyle(), buffers);
    for (let i = 0; i < 100; i++) {
      const first = colourAt(colours, buffers.vertexOffsets[i]!);
      for (let v = buffers.vertexOffsets[i]!; v < buffers.vertexOffsets[i + 1]!; v++) {
        expect(colourAt(colours, v)).toEqual(first);
      }
    }
  });

  it("shades only land, and leaves flat land unshaded", () => {
    const factors = colourer.hillShade(world, "surface", 1);
    for (let i = 0; i < world.mesh.length; i++) {
      if (!isLand(world)(i)) expect(factors[i]).toBe(1);
    }
    expect(Array.from(factors).some((f) => f > 1)).toBe(true);
    expect(Array.from(factors).some((f) => f < 1)).toBe(true);

    const flat: World = {
      ...world,
      layers: {
        surface: world.layers.surface.map((c) => ({ ...c, height: c.height >= world.seaLevel ? 0.6 : c.height })),
      },
    };
    const flatFactors = colourer.hillShade(flat, "surface", 1);
    for (let i = 0; i < world.mesh.length; i++) {
      const touchesWater = world.mesh[i]!.neighbours.some((nb) => !isLand(world)(nb));
      if (isLand(world)(i) && !touchesWater) expect(flatFactors[i]).toBeCloseTo(1);
    }
  });
});

describe("painted styles", () => {
  const buffers = buildCellBuffers(world.mesh, polygons);
  const colourer = new CellColourer();

  it("makes Storybook the default, smooth and decorated, with its own ink", () => {
    const style = StyleRegistry.standard().default;
    expect(style.id).toBe("storybook");
    expect(style.look?.smooth).toBe(true);
    expect(style.look?.decorations).toEqual(expect.arrayContaining(["coastline", "frame", "compass"]));
    expect(style.look?.ink).toBeDefined();
    expect(style.look?.ink).not.toEqual(DEFAULT_INK);
  });

  it("keeps the paper texture for the Parchment look", () => {
    expect(PaintedStyle.parchment().look?.decorations).toContain("paper");
  });

  it("gives every preset its own id and key", () => {
    const presets = [PaintedStyle.storybook(), PaintedStyle.arcane(), PaintedStyle.parchment()];
    expect(new Set(presets.map((s) => s.id)).size).toBe(3);
    expect(
      new Set(
        StyleRegistry.standard()
          .list()
          .map((s) => s.key),
      ).size,
    ).toBe(StyleRegistry.standard().list().length);
  });

  it("paints the same swirls for the same seed, and changes the colours", () => {
    const arcane = PaintedStyle.arcane();
    const a = colourer.colour(world, "surface", arcane, buffers);
    const b = colourer.colour(world, "surface", arcane, buffers);
    expect(Array.from(a)).toEqual(Array.from(b));

    const calm: MapStyle = {
      id: "calm",
      label: "Calm",
      key: "0",
      look: { ...arcane.look, variation: { amount: 0, swirls: 3, tints: ["#000000", "#000000"] } },
      cellColour: (cell, ctx) => arcane.cellColour(cell, ctx),
      legend: (ctx) => arcane.legend(ctx),
    };
    const plain = colourer.colour(world, "surface", calm, buffers);
    expect(Array.from(plain)).not.toEqual(Array.from(a));
  });
});
