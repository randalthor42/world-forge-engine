import { describe, expect, it } from "vitest";
import { generateWorld, GENERATION_STEPS, GenerationError } from "../src/engine/generate";
import { worldToText } from "../src/world/save";
import { defaultSettings } from "../src/world/settings";
import { POSITION_DECIMALS, roundTo, VALUE_DECIMALS } from "../src/engine/precision";
import { smallWorld } from "./helpers";

describe("generation", () => {
  it("gives the same world for the same seed and settings", () => {
    const a = smallWorld("same-seed");
    const b = smallWorld("same-seed");
    expect(worldToText(a.world)).toBe(worldToText(b.world));
    expect(Array.from(a.polygons.vertices)).toEqual(Array.from(b.polygons.vertices));
  });

  it("gives the same world at the default size too", () => {
    const settings = defaultSettings();
    expect(worldToText(generateWorld("big", settings).world)).toBe(worldToText(generateWorld("big", settings).world));
  });

  it("gives a different world for a different seed", () => {
    expect(worldToText(smallWorld("seed-one").world)).not.toBe(worldToText(smallWorld("seed-two").world));
  });

  it("keeps steps independent: sea level does not move points or heights", () => {
    const low = smallWorld("streams", { seaLevel: 0.3 }).world;
    const high = smallWorld("streams", { seaLevel: 0.6 }).world;
    expect(high.mesh).toEqual(low.mesh);
    expect(high.layers.surface.map((c) => c.height)).toEqual(low.layers.surface.map((c) => c.height));
  });

  it("keeps steps independent: roughness does not move the points", () => {
    const a = smallWorld("streams", { roughness: 0 }).world;
    const b = smallWorld("streams", { roughness: 1 }).world;
    expect(b.mesh.map((c) => [c.x, c.y])).toEqual(a.mesh.map((c) => [c.x, c.y]));
  });

  it("keeps height and moisture in [0, 1] and marks every surface cell as existing", () => {
    for (const cell of smallWorld("ranges").world.layers.surface) {
      expect(cell.exists).toBe(true);
      expect(cell.height).toBeGreaterThanOrEqual(0);
      expect(cell.height).toBeLessThanOrEqual(1);
      expect(cell.moisture).toBeGreaterThanOrEqual(0);
      expect(cell.moisture).toBeLessThanOrEqual(1);
    }
  });

  it("makes the map edge water and gives about 40% land at sea level 0.40", () => {
    for (const seed of ["edge-a", "edge-b", "edge-c"]) {
      const { world } = smallWorld(seed);
      const surface = world.layers.surface;
      for (const cell of world.mesh.filter((c) => c.isEdge)) {
        expect(surface[cell.id]!.height, `edge cell ${cell.id} on ${seed}`).toBeLessThan(world.seaLevel);
      }
      const land = surface.filter((c) => c.height >= world.seaLevel).length / surface.length;
      expect(land).toBeGreaterThan(0.35);
      expect(land).toBeLessThan(0.45);
    }
  });

  it("stores positions and values rounded, so files are short and round-trip exactly", () => {
    const { world } = smallWorld("rounding");
    for (const cell of world.mesh) {
      expect(roundTo(cell.x, POSITION_DECIMALS)).toBe(cell.x);
      expect(roundTo(cell.y, POSITION_DECIMALS)).toBe(cell.y);
    }
    for (const cell of world.layers.surface) {
      expect(roundTo(cell.height, VALUE_DECIMALS)).toBe(cell.height);
      expect(roundTo(cell.moisture, VALUE_DECIMALS)).toBe(cell.moisture);
    }
  });

  it("starts with an empty feature list and only the surface layer", () => {
    const { world } = smallWorld();
    expect(world.features.size).toBe(0);
    expect(Object.keys(world.layers)).toEqual(["surface"]);
    expect(world.layers.surface).toHaveLength(world.mesh.length);
  });

  it("runs the steps in order and reports each one", () => {
    const events: string[] = [];
    const result = smallWorld("progress");
    generateWorld(
      "progress",
      { ...defaultSettings(), cells: 1_000 },
      {
        onProgress: (e) => events.push(`${e.stepId}:${e.done ? "done" : "start"}`),
      },
    );
    const ids = GENERATION_STEPS.map((s) => s.id);
    expect(ids).toEqual(["points", "cells", "height", "moisture"]);
    expect(events).toEqual(ids.flatMap((id) => [`${id}:start`, `${id}:done`]));
    expect(result.timings.map((t) => t.id)).toEqual(ids);
    for (const t of result.timings) expect(t.ms).toBeGreaterThanOrEqual(0);
  });

  it("rejects bad settings and seeds with a message", () => {
    expect(() => generateWorld("ok", { ...defaultSettings(), cells: 60_000 })).toThrow(GenerationError);
    try {
      generateWorld("   ", { cells: 500, seaLevel: 0.9, roughness: -1 });
      expect.unreachable();
    } catch (err) {
      const problems = (err as GenerationError).problems;
      expect(problems).toContain("Seed must not be empty");
      expect(problems.some((p) => p.includes("Map size") && p.includes("1000 and 50000"))).toBe(true);
      expect(problems.some((p) => p.includes("Sea level"))).toBe(true);
      expect(problems.some((p) => p.includes("Roughness"))).toBe(true);
    }
  });
});
