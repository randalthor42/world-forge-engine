import { FractalNoise, SimplexNoise } from "../noise";
import { randInt, randRange } from "../random";
import { need, type GenerationStep, type StepContext } from "../pipeline";
import { roundTo, VALUE_DECIMALS } from "../precision";

export interface HeightOptions {
  /**
   * Shape of the rank rescale. The share of cells below sea level `s` is
   * `s^(1/curve)`, so 1.8 leaves about 40% land at sea level 0.40.
   */
  curve: number;
  /** Width of the band along the map edge that is pulled down to sea, as a share of the short side. */
  edgeMargin: number;
}

const DEFAULT_HEIGHT: HeightOptions = { curve: 1.8, edgeMargin: 0.12 };

/**
 * Height in [0, 1], built from layers:
 * 1. a few broad seeded bumps that become the main landmasses,
 * 2. fractal noise whose strength and detail follow `roughness`,
 * 3. a falloff that pulls the map edges down so the edge is sea.
 *
 * The raw values are then rescaled by rank with a fixed curve. This keeps the
 * shape of the terrain but makes sea level mean the same thing on every seed.
 */
export class HeightStep implements GenerationStep {
  readonly id = "height";
  readonly label = "Height";
  private readonly options: HeightOptions;

  constructor(options: Partial<HeightOptions> = {}) {
    this.options = { ...DEFAULT_HEIGHT, ...options };
  }

  run({ settings, width, height, rng, state }: StepContext): void {
    const mesh = need(state.mesh, "cells", this.id);
    const surface = need(state.surface, "a surface layer", this.id);
    const short = Math.min(width, height);
    const roughness = settings.roughness;
    const noise = new FractalNoise(new SimplexNoise(rng), 6, 0.35 + 0.3 * roughness, 2.5 / short);
    const noiseWeight = 0.3 + 0.45 * roughness;
    const margin = this.options.edgeMargin * short;

    const bumps = Array.from({ length: randInt(rng, 3, 7) }, () => ({
      x: randRange(rng, 0.2, 0.8) * width,
      y: randRange(rng, 0.2, 0.8) * height,
      radius: randRange(rng, 0.15, 0.35) * short,
      peak: randRange(rng, 0.5, 1),
    }));

    const raw = new Float64Array(mesh.length);
    for (const cell of mesh) {
      let bump = 0;
      for (const b of bumps) {
        const dx = cell.x - b.x;
        const dy = cell.y - b.y;
        bump = Math.max(bump, b.peak * Math.exp(-(dx * dx + dy * dy) / (2 * b.radius * b.radius)));
      }
      let h = (1 - noiseWeight) * bump + noiseWeight * (noise.sample(cell.x, cell.y) * 0.5 + 0.5);
      const toEdge = Math.min(cell.x, width - cell.x, cell.y, height - cell.y);
      h *= HeightStep.smoothstep(Math.min(1, toEdge / margin));
      raw[cell.id] = h;
    }

    /** Ties are broken by cell id so the order never depends on the sort algorithm. */
    const order = mesh.map((c) => c.id).sort((a, b) => raw[a]! - raw[b]! || a - b);
    const last = Math.max(1, order.length - 1);
    order.forEach((id, rank) => {
      surface[id]!.height = roundTo(Math.pow(rank / last, this.options.curve), VALUE_DECIMALS);
    });
  }

  private static smoothstep(t: number): number {
    return t * t * (3 - 2 * t);
  }
}
