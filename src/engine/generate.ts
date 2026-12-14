import { runSteps, need, type GenerationState, type ProgressListener, type Step, type StepTiming } from "./pipeline";
import type { CellPolygons } from "./mesh";
import { pointsStep } from "./steps/points";
import { cellsStep } from "./steps/cells";
import { heightStep } from "./steps/height";
import { moistureStep } from "./steps/moisture";
import { now } from "./clock";
import { validateSeed, validateSettings } from "../world/settings";
import { MAP_HEIGHT, MAP_WIDTH, type World, type WorldSettings } from "../world/types";

/** The generation steps, in the order they run. */
export const GENERATION_STEPS: readonly Step[] = [pointsStep, cellsStep, heightStep, moistureStep];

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

/** Generate a world. Same seed, settings and code give the same world. */
export function generateWorld(seed: string, settings: WorldSettings, options: GenerateOptions = {}): GenerationResult {
  const seedCheck = validateSeed(seed);
  const settingsCheck = validateSettings(settings);
  const problems = [
    ...(seedCheck.ok ? [] : seedCheck.errors),
    ...(settingsCheck.ok ? [] : settingsCheck.errors),
  ];
  if (!seedCheck.ok || !settingsCheck.ok) throw new GenerationError(problems);

  const cleanSeed = seedCheck.value;
  const cleanSettings = settingsCheck.value;
  const state: GenerationState = {};
  const start = now();
  const timings = runSteps(
    GENERATION_STEPS,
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
  return { world, polygons: need(state.polygons, "cell polygons", "generate"), timings, totalMs: now() - start };
}
