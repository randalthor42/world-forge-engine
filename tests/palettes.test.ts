import { describe, expect, it } from "vitest";
import { cellColour, legendFor, VIEW_MODES } from "../src/render/palettes";
import { emptyLayerCell } from "../src/world/types";

describe("palettes", () => {
  it("give every view a valid colour across the whole range", () => {
    for (const mode of VIEW_MODES) {
      for (let h = 0; h <= 1; h += 0.05) {
        for (const m of [0, 0.5, 1]) {
          const rgb = cellColour(mode, { ...emptyLayerCell(), height: h, moisture: m }, 0.4);
          for (const c of rgb) {
            expect(c).toBeGreaterThanOrEqual(0);
            expect(c).toBeLessThanOrEqual(1);
          }
        }
      }
      expect(legendFor(mode, 0.4).gradient).toMatch(/^linear-gradient/);
    }
  });

  it("draw water and land differently in terrain view", () => {
    const water = cellColour("terrain", { ...emptyLayerCell(), height: 0.39 }, 0.4);
    const land = cellColour("terrain", { ...emptyLayerCell(), height: 0.41, moisture: 0.5 }, 0.4);
    expect(water[2]).toBeGreaterThan(water[0]);
    expect(land[1]).toBeGreaterThan(land[2]);
  });
});
