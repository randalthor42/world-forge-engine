import type { Clock } from "../engine/clock";
import type { CellPolygons } from "../engine/mesh";
import type { StepTiming } from "../engine/pipeline";
import type { WorldBuilder } from "../engine/world-generator";
import { GenerationError } from "../engine/world-generator";
import type { WorldReader } from "../engine/world-loader";
import { buildCellBuffers } from "../render/buffers";
import { CoastlineBuilder, type MapArtBuilder } from "../render/coastline-builder";
import { SaveFileError } from "../world/save";
import type { World } from "../world/types";
import type { WorkerRequest, WorkerResponse } from "./protocol";

export type Reply = (message: WorkerResponse, transfer?: Transferable[]) => void;

/**
 * Answers requests inside the worker: generate or open a world, build its draw
 * buffers and coastlines, and reply with typed arrays transferred rather than copied. Its
 * collaborators are injected, so it runs the same in a test as in a worker.
 */
export class WorkerHost {
  constructor(
    private readonly generator: WorldBuilder,
    private readonly loader: WorldReader,
    private readonly clock: Clock,
    private readonly reply: Reply,
    private readonly coastlines: MapArtBuilder = new CoastlineBuilder(),
  ) {}

  handle(request: WorkerRequest): void {
    const startedAt = this.clock.now();
    try {
      if (request.kind === "generate") {
        const result = this.generator.generate(request.seed, request.settings, {
          onProgress: (progress) =>
            this.reply({ id: request.id, kind: "progress", event: { ...progress, total: progress.total + 1 } }),
        });
        this.finish(request.id, result.world, result.polygons, result.timings, startedAt);
      } else {
        const loaded = this.loader.load(request.text);
        const ms = this.clock.now() - startedAt;
        this.finish(request.id, loaded.world, loaded.polygons, [{ id: "open", label: "Open file", ms }], startedAt);
      }
    } catch (err) {
      const problems =
        err instanceof GenerationError || err instanceof SaveFileError
          ? err.problems
          : [err instanceof Error ? err.message : String(err)];
      this.reply({ id: request.id, kind: "error", problems });
    }
  }

  /** Build the draw buffers and coastlines, report them as one more step, then send everything. */
  private finish(id: number, world: World, polygons: CellPolygons, timings: StepTiming[], startedAt: number): void {
    const index = timings.length;
    const meta = { stepId: "buffers", label: "Drawing data", index, total: index + 1 };
    this.reply({ id, kind: "progress", event: { ...meta, done: false } });
    const start = this.clock.now();
    const buffers = buildCellBuffers(world.mesh, polygons);
    const coastlines = this.coastlines.build(world, polygons);
    const ms = this.clock.now() - start;
    this.reply({ id, kind: "progress", event: { ...meta, done: true, ms } });
    const all = [...timings, { id: "buffers", label: meta.label, ms }];
    this.reply(
      { id, kind: "done", world, polygons, buffers, coastlines, timings: all, totalMs: this.clock.now() - startedAt },
      [
        polygons.offsets.buffer,
        polygons.vertices.buffer,
        buffers.positions.buffer,
        buffers.indices.buffer,
        buffers.borders.buffer,
        buffers.vertexOffsets.buffer,
        buffers.corners.buffer,
      ],
    );
  }
}
