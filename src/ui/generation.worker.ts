import { generateWorld, GenerationError } from "../engine/generate";
import type { CellPolygons } from "../engine/mesh";
import { openWorld } from "../engine/open";
import type { StepTiming } from "../engine/pipeline";
import { now } from "../engine/clock";
import { buildCellBuffers } from "../render/buffers";
import { SaveFileError } from "../world/save";
import type { World } from "../world/types";
import type { WorkerRequest, WorkerResponse } from "./protocol";

/**
 * Runs generation, file loading and the building of draw buffers off the main
 * thread, so the page never freezes.
 *
 * The scope is typed by hand because the DOM and WebWorker type libraries
 * cannot both be loaded in one project.
 */
const scope = self as unknown as {
  postMessage(message: WorkerResponse, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

function reply(message: WorkerResponse, transfer: Transferable[] = []): void {
  scope.postMessage(message, transfer);
}

/** Build the draw buffers, report it as one more step, and send everything with its arrays transferred, not copied. */
function finish(id: number, world: World, polygons: CellPolygons, timings: StepTiming[], startedAt: number): void {
  const index = timings.length;
  const meta = { stepId: "buffers", label: "Draw buffers", index, total: index + 1 };
  reply({ id, kind: "progress", event: { ...meta, done: false } });
  const start = now();
  const buffers = buildCellBuffers(world.mesh, polygons);
  const ms = now() - start;
  reply({ id, kind: "progress", event: { ...meta, done: true, ms } });
  reply(
    {
      id,
      kind: "done",
      world,
      polygons,
      buffers,
      timings: [...timings, { id: "buffers", label: meta.label, ms }],
      totalMs: now() - startedAt,
    },
    [
      polygons.offsets.buffer,
      polygons.vertices.buffer,
      buffers.positions.buffer,
      buffers.indices.buffer,
      buffers.borders.buffer,
      buffers.vertexOffsets.buffer,
    ],
  );
}

scope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  const startedAt = now();
  try {
    if (request.kind === "generate") {
      const result = generateWorld(request.seed, request.settings, {
        onProgress: (progress) =>
          reply({ id: request.id, kind: "progress", event: { ...progress, total: progress.total + 1 } }),
      });
      finish(request.id, result.world, result.polygons, result.timings, startedAt);
    } else {
      const opened = openWorld(request.text);
      finish(
        request.id,
        opened.world,
        opened.polygons,
        [{ id: "open", label: "Open file", ms: now() - startedAt }],
        startedAt,
      );
    }
  } catch (err) {
    const problems =
      err instanceof GenerationError || err instanceof SaveFileError
        ? err.problems
        : [err instanceof Error ? err.message : String(err)];
    reply({ id: request.id, kind: "error", problems });
  }
};
