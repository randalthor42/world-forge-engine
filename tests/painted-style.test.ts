import { describe, expect, it } from "vitest";
import { BoundaryTracer } from "../src/render/boundary-tracer";
import { buildCellBuffers, NO_CORNER } from "../src/render/buffers";
import { CellColourer } from "../src/render/cell-colourer";
import { CoastlineBuilder } from "../src/render/coastline-builder";
import { LandLevels } from "../src/render/land-levels";
import { DEFAULT_INK, HeightStyle, StyleRegistry, TerrainStyle } from "../src/render/map-style";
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

  it("joins edges even when a corner is listed twice in a row, as where four cells meet", () => {
    const mesh = [{ neighbours: [1] }, { neighbours: [0] }];
    /** Cell 0 lists the corner (1, 0) twice; cell 1 lists it once. They share the edge (1, 0) to (1, 1). */
    const polygons = {
      offsets: new Uint32Array([0, 5, 9]),
      vertices: new Float32Array([0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 2, 0, 2, 1, 1, 1]),
    };
    const lines = new BoundaryTracer(mesh, polygons).trace((id) => id === 0);
    expect(lines).toHaveLength(1);
    expect([...lines[0]!.points].sort()).toEqual([0, 1, 1, 1]);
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
  const lines = new CoastlineBuilder({ shelfDistances: [4, 1], landLevels: new LandLevels(6) }).build(world, polygons);

  it("traces the coast and one set of lines per shelf", () => {
    expect(lines.coast.length).toBeGreaterThan(0);
    expect(lines.shelves).toHaveLength(2);
    for (const shelf of lines.shelves) expect(shelf.length).toBeGreaterThan(0);
    for (const shelf of lines.shelves) expect(shelf.every((l) => l.closed)).toBe(true);
    for (const level of lines.levels) expect(level.lines.every((l) => l.closed)).toBe(true);
  });

  it("traces land levels from low to high, each no bigger than the one below", () => {
    expect(lines.levels.length).toBeGreaterThan(1);
    expect(lines.levels.length).toBeLessThanOrEqual(5);
    const ats = lines.levels.map((l) => l.at);
    expect(ats).toEqual([...ats].sort((a, b) => a - b));
    for (const at of ats) {
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThanOrEqual(1);
    }
  });

  it("puts wave marks only on open sea, the same ones for the same seed", () => {
    expect(lines.waves.length % 2).toBe(0);
    expect(lines.waves.length).toBeGreaterThan(0);
    const again = new CoastlineBuilder({ shelfDistances: [4, 1], landLevels: new LandLevels(6) }).build(
      world,
      polygons,
    );
    expect(again.waves).toEqual(lines.waves);
    for (let i = 0; i < lines.waves.length; i += 2) {
      const x = lines.waves[i]!;
      const y = lines.waves[i + 1]!;
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(world.width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(world.height);
    }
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
    const colours = colourer.colour(world, "surface", new TerrainStyle(), buffers);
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

  it("paints flat cells when the style asks for no blending or shading", () => {
    const colours = colourer.colour(world, "surface", new HeightStyle(), buffers);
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
  it("makes Storybook the default, painted with fills and decorated, with its own ink", () => {
    const style = StyleRegistry.standard().default;
    expect(style.id).toBe("storybook");
    expect(style.look?.fills).toBeDefined();
    expect(style.look?.decorations).toEqual(
      expect.arrayContaining(["waves", "coastline", "frame", "compass", "scale"]),
    );
    expect(style.look?.ink).toBeDefined();
    expect(style.look?.ink).not.toEqual(DEFAULT_INK);
  });

  it("keeps the paper texture for the Parchment look and the glows for Arcane", () => {
    expect(PaintedStyle.parchment().look.decorations).toContain("paper");
    expect(PaintedStyle.arcane().look.variation?.amount).toBeGreaterThan(0);
  });

  it("gives every style its own id and key, and a scale bar", () => {
    const all = StyleRegistry.standard().list();
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    expect(new Set(all.map((s) => s.key)).size).toBe(all.length);
    for (const style of all) expect(style.look?.decorations).toContain("scale");
  });

  it("colours cells by the same steps as the fills: one colour per level, sea flat", () => {
    const style = PaintedStyle.storybook();
    const ctx = { seaLevel: world.seaLevel };
    const seaColours = new Set<string>();
    const landColours = new Set<string>();
    for (const cell of world.layers.surface) {
      const key = style.cellColour(cell, ctx).join(",");
      (cell.height < world.seaLevel ? seaColours : landColours).add(key);
    }
    expect(seaColours.size).toBe(1);
    expect(landColours.size).toBeGreaterThan(1);
    expect(landColours.size).toBeLessThanOrEqual(LandLevels.standard().count);
  });
});

describe("land levels", () => {
  const levels = new LandLevels(12, 0.5);

  it("starts each level where the one below ends, with wide lowlands and narrow summits", () => {
    for (let i = 0; i < levels.count; i++) {
      const h = levels.height(i, 0.4);
      expect(levels.levelOf(h + 1e-9, 0.4)).toBe(i);
      if (i > 0) expect(levels.levelOf(h - 1e-9, 0.4)).toBe(i - 1);
    }
    const first = levels.start(1) - levels.start(0);
    const last = 1 - levels.start(levels.count - 1);
    expect(first).toBeGreaterThan(last * 3);
  });

  it("keeps every land height in a level and gives even steps with curve 1", () => {
    expect(levels.levelOf(0.4, 0.4)).toBe(0);
    expect(levels.levelOf(1, 0.4)).toBe(levels.count - 1);
    expect(new LandLevels(4, 1).height(2, 0)).toBeCloseTo(0.5);
  });
});
