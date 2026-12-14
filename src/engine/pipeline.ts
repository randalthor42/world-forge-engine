import type { CellPolygons } from "./mesh";
import { SystemClock, type Clock } from "./clock";
import { RandomStreams, type Rng } from "./random";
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

/**
 * One stage of generation. Each step does one job and talks to the others only
 * through the shared state, so steps can be added or replaced without editing
 * the pipeline.
 */
export interface GenerationStep {
  readonly id: string;
  readonly label: string;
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

/** Runs steps in order, gives each its own random stream, and times them. */
export class GenerationPipeline {
  constructor(
    readonly steps: readonly GenerationStep[],
    private readonly clock: Clock = new SystemClock(),
  ) {
    const ids = new Set<string>();
    for (const step of steps) {
      if (ids.has(step.id)) throw new Error(`Two generation steps share the id "${step.id}"`);
      ids.add(step.id);
    }
  }

  run(base: Omit<StepContext, "rng" | "state">, state: GenerationState, onProgress?: ProgressListener): StepTiming[] {
    const streams = new RandomStreams(base.seed);
    const timings: StepTiming[] = [];
    this.steps.forEach((step, index) => {
      const meta = { stepId: step.id, label: step.label, index, total: this.steps.length };
      onProgress?.({ ...meta, done: false });
      const start = this.clock.now();
      step.run({ ...base, rng: streams.stream("step", step.id), state });
      const ms = this.clock.now() - start;
      timings.push({ id: step.id, label: step.label, ms });
      onProgress?.({ ...meta, done: true, ms });
    });
    return timings;
  }
}

/** Read a value an earlier step should have produced, with a clear error if the order is wrong. */
export function need<T>(value: T | undefined, what: string, step: string): T {
  if (value === undefined) throw new Error(`Step "${step}" needs ${what}, which an earlier step should have made`);
  return value;
}
