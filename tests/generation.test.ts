import { describe, expect, it } from "vitest";
import { defaultSteps, GenerationError, WorldGenerator } from "../src/engine/world-generator";
import type { GenerationStep, StepContext } from "../src/engine/pipeline";
import { defaultSettings } from "../src/world/settings";
import { POSITION_DECIMALS, roundTo, VALUE_DECIMALS } from "../src/engine/precision";
import { asText, generator, smallWorld } from "./helpers";

describe("generation", () => {
  it("gives the same world for the same seed and settings", () => {
    const a = smallWorld("same-seed");
    const b = smallWorld("same-seed");
    expect(asText(a.world)).toBe(asText(b.world));
    expect(Array.from(a.polygons.vertices)).toEqual(Array.from(b.polygons.vertices));
  });

  it("gives the same world at the default size too", () => {
    const settings = defaultSettings();
    expect(asText(generator.generate("big", settings).world)).toBe(asText(generator.generate("big", settings).world));
  });

  it("gives a different world for a different seed", () => {
    expect(asText(smallWorld("seed-one").world)).not.toBe(asText(smallWorld("seed-two").world));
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
    generator.generate(
      "progress",
      { ...defaultSettings(), cells: 1_000 },
      {
        onProgress: (e) => events.push(`${e.stepId}:${e.done ? "done" : "start"}`),
      },
    );
    const ids = generator.steps.map((s) => s.id);
    expect(ids).toEqual(["points", "cells", "height", "moisture"]);
    expect(events).toEqual(ids.flatMap((id) => [`${id}:start`, `${id}:done`]));
    expect(result.timings.map((t) => t.id)).toEqual(ids);
    for (const t of result.timings) expect(t.ms).toBeGreaterThanOrEqual(0);
  });

  it("rejects bad settings and seeds with a message", () => {
    expect(() => generator.generate("ok", { ...defaultSettings(), cells: 60_000 })).toThrow(GenerationError);
    try {
      generator.generate("   ", { cells: 500, seaLevel: 0.9, roughness: -1 });
      expect.unreachable();
    } catch (err) {
      const problems = (err as GenerationError).problems;
      expect(problems).toContain("Seed must not be empty");
      expect(problems.some((p) => p.includes("Map size") && p.includes("1000 and 50000"))).toBe(true);
      expect(problems.some((p) => p.includes("Sea level"))).toBe(true);
      expect(problems.some((p) => p.includes("Roughness"))).toBe(true);
    }
  });

  it("takes extra steps without changing what the earlier steps made", () => {
    /** A stand-in for a later feature rule: tags high land, drawing from its own random stream. */
    class TagPeaksStep implements GenerationStep {
      readonly id = "tag-peaks";
      readonly label = "Tag peaks";
      run({ state, rng }: StepContext): void {
        for (const cell of state.surface ?? []) if (cell.height > 0.9 && rng() < 2) cell.tags.add("peak");
      }
    }
    const extended = new WorldGenerator({ steps: [...defaultSteps(), new TagPeaksStep()] });
    const plain = smallWorld("extend").world;
    const tagged = extended.generate("extend", { ...plain.settings }).world;
    expect(tagged.layers.surface.map((c) => c.height)).toEqual(plain.layers.surface.map((c) => c.height));
    expect(tagged.layers.surface.map((c) => c.moisture)).toEqual(plain.layers.surface.map((c) => c.moisture));
    const peaks = tagged.layers.surface.filter((c) => c.tags.has("peak"));
    expect(peaks.length).toBeGreaterThan(0);
    expect(peaks.every((c) => c.height > 0.9)).toBe(true);
  });

  it("refuses two steps with the same id", () => {
    expect(() => new WorldGenerator({ steps: [...defaultSteps(), ...defaultSteps()] })).toThrow(
      /share the id "points"/,
    );
  });
});
