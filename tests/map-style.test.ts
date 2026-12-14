import { describe, expect, it } from "vitest";
import { ColourRamp } from "../src/render/colour";
import { StyleRegistry, TerrainStyle, type MapStyle } from "../src/render/map-style";
import { emptyLayerCell } from "../src/world/types";

describe("map styles", () => {
  const registry = StyleRegistry.standard();

  it("give every style a valid colour across the whole range, and a legend", () => {
    for (const style of registry.list()) {
      for (let h = 0; h <= 1; h += 0.05) {
        for (const m of [0, 0.5, 1]) {
          const rgb = style.cellColour({ ...emptyLayerCell(), height: h, moisture: m }, { seaLevel: 0.4 });
          for (const c of rgb) {
            expect(c).toBeGreaterThanOrEqual(0);
            expect(c).toBeLessThanOrEqual(1);
          }
        }
      }
      expect(style.legend({ seaLevel: 0.4 }).gradient).toMatch(/^linear-gradient/);
    }
  });

  it("draw water and land differently in terrain view", () => {
    const terrain = new TerrainStyle();
    const water = terrain.cellColour({ ...emptyLayerCell(), height: 0.39 }, { seaLevel: 0.4 });
    const land = terrain.cellColour({ ...emptyLayerCell(), height: 0.41, moisture: 0.5 }, { seaLevel: 0.4 });
    expect(water[2]).toBeGreaterThan(water[0]);
    expect(land[1]).toBeGreaterThan(land[2]);
  });

  it("are found by id, keep their order, and have unique ids and keys", () => {
    const ids = registry.list().map((s) => s.id);
    expect(registry.default.id).toBe(ids[0]);
    expect(registry.get("height").label).toBe("Height");
    expect(() => registry.get("nope")).toThrow(/Unknown map style/);
    expect(new Set(registry.list().map((s) => s.key)).size).toBe(ids.length);
  });

  it("accept a new style without changing the registry", () => {
    const sepia: MapStyle = {
      id: "sepia",
      label: "Sepia",
      key: "9",
      cellColour: () => [0.6, 0.5, 0.3],
      legend: () => ({ title: "Sepia", gradient: "linear-gradient(to right, #000, #fff)", ticks: [], note: "" }),
    };
    const custom = new StyleRegistry([...registry.list(), sepia]);
    expect(custom.get("sepia")).toBe(sepia);
    expect(() => new StyleRegistry([sepia, sepia])).toThrow(/share the id/);
  });
});

describe("colour ramp", () => {
  it("hits its stops and clamps outside them", () => {
    const ramp = new ColourRamp([
      { at: 0, colour: "#000000" },
      { at: 1, colour: "#ffffff" },
    ]);
    expect(ramp.at(0)).toEqual([0, 0, 0]);
    expect(ramp.at(1)).toEqual([1, 1, 1]);
    expect(ramp.at(2)).toEqual([1, 1, 1]);
    expect(ramp.at(0.5)[0]).toBeCloseTo(0.5);
  });
});
