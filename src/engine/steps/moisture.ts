import { createNoise2D, fractalNoise } from "../noise";
import { need, type Step } from "../pipeline";
import { roundTo, VALUE_DECIMALS } from "../precision";

/**
 * Moisture in [0, 1]: seeded fractal noise blended with nearness to water,
 * so coasts tend to be wetter than the heart of a continent. Water cells are 1.
 */
export const moistureStep: Step = {
  id: "moisture",
  label: "Moisture",
  run({ settings, height, width, rng, state }) {
    const mesh = need(state.mesh, "cells", "moisture");
    const surface = need(state.surface, "heights", "moisture");
    const noise = createNoise2D(rng);
    const frequency = 3 / Math.min(width, height);
    const seaLevel = settings.seaLevel;

    /** Breadth-first distance (in cell steps) from the nearest water cell. */
    const dist = new Int32Array(mesh.length).fill(-1);
    const queue = new Int32Array(mesh.length);
    let head = 0;
    let tail = 0;
    for (const cell of mesh) {
      if (surface[cell.id]!.height < seaLevel) {
        dist[cell.id] = 0;
        queue[tail++] = cell.id;
      }
    }
    while (head < tail) {
      const id = queue[head++]!;
      for (const nb of mesh[id]!.neighbours) {
        if (dist[nb] === -1) {
          dist[nb] = dist[id]! + 1;
          queue[tail++] = nb;
        }
      }
    }

    const reach = 12;
    for (const cell of mesh) {
      const layer = surface[cell.id]!;
      if (layer.height < seaLevel) {
        layer.moisture = 1;
        continue;
      }
      const d = dist[cell.id]!;
      const nearWater = d < 0 ? 0 : Math.max(0, 1 - d / reach);
      const n = fractalNoise(noise, cell.x * frequency, cell.y * frequency, 4, 0.5) * 0.5 + 0.5;
      layer.moisture = roundTo(clamp01(0.65 * n + 0.35 * nearWater), VALUE_DECIMALS);
    }
  },
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
