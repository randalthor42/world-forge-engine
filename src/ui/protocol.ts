import type { CellPolygons } from "../engine/mesh";
import type { CellBuffers } from "../render/buffers";
import type { ProgressEvent, StepTiming } from "../engine/pipeline";
import type { World, WorldSettings } from "../world/types";

/** Messages between the page and the generation worker. */
export type WorkerRequest =
  { id: number; kind: "generate"; seed: string; settings: WorldSettings } | { id: number; kind: "open"; text: string };

export interface WorldPayload {
  world: World;
  polygons: CellPolygons;
  buffers: CellBuffers;
  timings: StepTiming[];
  totalMs: number;
}

export type WorkerResponse =
  | { id: number; kind: "progress"; event: ProgressEvent }
  | ({ id: number; kind: "done" } & WorldPayload)
  | { id: number; kind: "error"; problems: string[] };
