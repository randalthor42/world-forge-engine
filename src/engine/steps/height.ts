import { createNoise2D, fractalNoise } from "../noise";
import { randRange, randInt } from "../random";
import { need, type Step } from "../pipeline";
import { roundTo, VALUE_DECIMALS } from "../precision";

/**
 * Height in [0, 1], built from layers:
 * 1. a few broad seeded bumps that become the main landmasses,
 * 2. fractal noise whose strength and detail follow `roughness`,
 * 3. a falloff that pulls the map edges down so the edge is sea.
 *
 * The raw values are then rescaled by rank with a fixed curve. This keeps the
 * shape of the terrain but makes sea level mean the same thing on every seed:
 * the share of cells below sea level s is s^(1/CURVE), so 0.40 gives about
 * 40% land whatever the roughness.
 */
const CURVE = 1.8;

export const heightStep: Step = {
  id: "height",
  label: "Height",
  run({ settings, width, height, rng, state }) {
    const mesh = need(state.mesh, "cells", "height");
    const surface = need(state.surface, "a surface layer", "height");
    const noise = createNoise2D(rng);
    const short = Math.min(width, height);

    const bumps = Array.from({ length: randInt(rng, 3, 7) }, () => ({
      x: randRange(rng, 0.2, 0.8) * width,
      y: randRange(rng, 0.2, 0.8) * height,
      radius: randRange(rng, 0.15, 0.35) * short,
      peak: randRange(rng, 0.5, 1),
    }));

    const roughness = settings.roughness;
    const noiseWeight = 0.3 + 0.45 * roughness;
    const persistence = 0.35 + 0.3 * roughness;
    const frequency = 2.5 / short;
    const margin = 0.12 * short;

    const raw = new Float64Array(mesh.length);
    for (const cell of mesh) {
      let bump = 0;
      for (const b of bumps) {
        const dx = cell.x - b.x;
        const dy = cell.y - b.y;
        bump = Math.max(bump, b.peak * Math.exp(-(dx * dx + dy * dy) / (2 * b.radius * b.radius)));
      }
      const n = fractalNoise(noise, cell.x * frequency, cell.y * frequency, 6, persistence);
      let h = (1 - noiseWeight) * bump + noiseWeight * (n * 0.5 + 0.5);
      const toEdge = Math.min(cell.x, width - cell.x, cell.y, height - cell.y);
      h *= smoothstep(Math.min(1, toEdge / margin));
      raw[cell.id] = h;
    }

    /** Ties are broken by cell id so the order never depends on the sort algorithm. */
    const order = mesh.map((c) => c.id).sort((a, b) => raw[a]! - raw[b]! || a - b);
    const last = Math.max(1, order.length - 1);
    order.forEach((id, rank) => {
      surface[id]!.height = roundTo(Math.pow(rank / last, CURVE), VALUE_DECIMALS);
    });
  },
};

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}
