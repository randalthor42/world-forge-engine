import type { CellPolygons } from "./mesh";
import type { Rng } from "./random";
import { createRng } from "./random";
import { now } from "./clock";
import type { LayerCell, MeshCell, WorldSettings } from "../world/types";

/** What the steps build up, one piece each. Later steps read what earlier steps wrote. */
export interface GenerationState {
  xs?: Float64Array;
  ys?: Float64Array;
  mesh?: MeshCell[];
  polygons?: CellPolygons;
  surface?: LayerCell[];
}

export interface StepContext {
  seed: string;
  settings: WorldSettings;
  width: number;
  height: number;
  /** This step's own random stream, keyed by the seed and the step id. */
  rng: Rng;
  state: GenerationState;
}

export interface Step {
  id: string;
  label: string;
  run(ctx: StepContext): void;
}

export interface StepTiming {
  id: string;
  label: string;
  ms: number;
}

export interface ProgressEvent {
  stepId: string;
  label: string;
  /** 0-based position of the step in the list. */
  index: number;
  total: number;
  /** False when the step starts, true when it has finished. */
  done: boolean;
  ms?: number;
}

export type ProgressListener = (event: ProgressEvent) => void;

export function runSteps(
  steps: readonly Step[],
  base: Omit<StepContext, "rng" | "state">,
  state: GenerationState,
  onProgress?: ProgressListener,
): StepTiming[] {
  const timings: StepTiming[] = [];
  steps.forEach((step, index) => {
    const meta = { stepId: step.id, label: step.label, index, total: steps.length };
    onProgress?.({ ...meta, done: false });
    const start = now();
    step.run({ ...base, rng: createRng(base.seed, "step", step.id), state });
    const ms = now() - start;
    timings.push({ id: step.id, label: step.label, ms });
    onProgress?.({ ...meta, done: true, ms });
  });
  return timings;
}

/** Read a value an earlier step should have produced, with a clear error if the order is wrong. */
export function need<T>(value: T | undefined, what: string, step: string): T {
  if (value === undefined) throw new Error(`Step "${step}" needs ${what}, which an earlier step should have made`);
  return value;
}
