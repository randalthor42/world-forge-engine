import type { GenerationStep, StepContext } from "../pipeline";
import { POSITION_DECIMALS, roundTo } from "../precision";

/**
 * Jittered grid: one point per grid square, nudged at random inside it.
 * This gives irregular cells of fairly even size, with about `settings.cells` points.
 */
export class PointsStep implements GenerationStep {
  readonly id = "points";
  readonly label = "Points";

  /** @param jitter How far a point may move from its square's centre, as a share of the square (0 to 1). */
  constructor(private readonly jitter = 0.8) {}

  run({ settings, width, height, rng, state }: StepContext): void {
    const cols = Math.max(2, Math.round(Math.sqrt((settings.cells * width) / height)));
    const rows = Math.max(2, Math.round(settings.cells / cols));
    const sx = width / cols;
    const sy = height / rows;
    const xs = new Float64Array(cols * rows);
    const ys = new Float64Array(cols * rows);
    let i = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        xs[i] = roundTo((c + 0.5 + (rng() - 0.5) * this.jitter) * sx, POSITION_DECIMALS);
        ys[i] = roundTo((r + 0.5 + (rng() - 0.5) * this.jitter) * sy, POSITION_DECIMALS);
        i++;
      }
    }
    state.xs = xs;
    state.ys = ys;
  }
}
