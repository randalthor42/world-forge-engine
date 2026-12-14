import { SystemClock, type Clock } from "./clock";
import { VoronoiMeshBuilder, type CellPolygons } from "./mesh";
import {
  GenerationPipeline,
  need,
  type GenerationState,
  type GenerationStep,
  type ProgressListener,
  type StepTiming,
} from "./pipeline";
import { CellsStep } from "./steps/cells";
import { HeightStep } from "./steps/height";
import { MoistureStep } from "./steps/moisture";
import { PointsStep } from "./steps/points";
import { WorldInputValidator, type InputChecker } from "../world/settings";
import { MAP_HEIGHT, MAP_WIDTH, type World, type WorldSettings } from "../world/types";

export class GenerationError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join("; "));
    this.name = "GenerationError";
  }
}

export interface GenerationResult {
  world: World;
  polygons: CellPolygons;
  timings: StepTiming[];
  totalMs: number;
}

export interface GenerateOptions {
  onProgress?: ProgressListener;
}

/** Makes a world from a seed and settings. */
export interface WorldBuilder {
  generate(seed: string, settings: WorldSettings, options?: GenerateOptions): GenerationResult;
}

export interface WorldGeneratorDeps {
  steps?: readonly GenerationStep[];
  validator?: InputChecker;
  clock?: Clock;
}

/** The steps of the base app, in the order they run. */
export function defaultSteps(): GenerationStep[] {
  return [new PointsStep(), new CellsStep(new VoronoiMeshBuilder()), new HeightStep(), new MoistureStep()];
}

/**
 * Turns a seed and settings into a world. Same seed, settings and steps give
 * the same world. The steps, validator and clock are injected, so later work
 * extends generation by passing more steps rather than editing this class.
 */
export class WorldGenerator implements WorldBuilder {
  private readonly pipeline: GenerationPipeline;
  private readonly validator: InputChecker;
  private readonly clock: Clock;

  constructor(deps: WorldGeneratorDeps = {}) {
    this.clock = deps.clock ?? new SystemClock();
    this.validator = deps.validator ?? new WorldInputValidator();
    this.pipeline = new GenerationPipeline(deps.steps ?? defaultSteps(), this.clock);
  }

  get steps(): readonly GenerationStep[] {
    return this.pipeline.steps;
  }

  generate(seed: string, settings: WorldSettings, options: GenerateOptions = {}): GenerationResult {
    const input = this.validator.check(seed, settings);
    if (!input.ok) throw new GenerationError(input.errors);
    const { seed: cleanSeed, settings: cleanSettings } = input.value;

    const state: GenerationState = {};
    const start = this.clock.now();
    const timings = this.pipeline.run(
      { seed: cleanSeed, settings: cleanSettings, width: MAP_WIDTH, height: MAP_HEIGHT },
      state,
      options.onProgress,
    );
    const world: World = {
      seed: cleanSeed,
      settings: { ...cleanSettings },
      width: MAP_WIDTH,
      height: MAP_HEIGHT,
      seaLevel: cleanSettings.seaLevel,
      mesh: need(state.mesh, "a mesh", "generate"),
      layers: { surface: need(state.surface, "a surface layer", "generate") },
      features: new Map(),
    };
    return {
      world,
      polygons: need(state.polygons, "cell polygons", "generate"),
      timings,
      totalMs: this.clock.now() - start,
    };
  }
}
