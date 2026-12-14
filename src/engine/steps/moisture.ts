import { FractalNoise, SimplexNoise } from "../noise";
import { need, type GenerationStep, type StepContext } from "../pipeline";
import { roundTo, VALUE_DECIMALS } from "../precision";
import { MeshTopology } from "../topology";

export interface MoistureOptions {
  /** How many cells inland the sea still makes the land wetter. */
  coastReach: number;
  /** Share of moisture that comes from nearness to water rather than noise (0 to 1). */
  coastWeight: number;
}

const DEFAULT_MOISTURE: MoistureOptions = { coastReach: 12, coastWeight: 0.35 };

/**
 * Moisture in [0, 1]: seeded fractal noise blended with nearness to water,
 * so coasts tend to be wetter than the heart of a continent. Water cells are 1.
 */
export class MoistureStep implements GenerationStep {
  readonly id = "moisture";
  readonly label = "Moisture";
  private readonly options: MoistureOptions;

  constructor(options: Partial<MoistureOptions> = {}) {
    this.options = { ...DEFAULT_MOISTURE, ...options };
  }

  run({ settings, height, width, rng, state }: StepContext): void {
    const mesh = need(state.mesh, "cells", this.id);
    const surface = need(state.surface, "heights", this.id);
    const noise = new FractalNoise(new SimplexNoise(rng), 4, 0.5, 3 / Math.min(width, height));
    const seaLevel = settings.seaLevel;
    const dist = new MeshTopology(mesh).distanceFrom((id) => surface[id]!.height < seaLevel);
    const { coastReach, coastWeight } = this.options;

    for (const cell of mesh) {
      const layer = surface[cell.id]!;
      if (layer.height < seaLevel) {
        layer.moisture = 1;
        continue;
      }
      const d = dist[cell.id]!;
      const nearWater = d < 0 ? 0 : Math.max(0, 1 - d / coastReach);
      const n = noise.sample(cell.x, cell.y) * 0.5 + 0.5;
      const value = Math.min(1, Math.max(0, (1 - coastWeight) * n + coastWeight * nearWater));
      layer.moisture = roundTo(value, VALUE_DECIMALS);
    }
  }
}
