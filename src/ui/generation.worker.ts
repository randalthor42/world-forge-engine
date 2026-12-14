import { generateWorld, GenerationError } from "../engine/generate";
import { openWorld } from "../engine/open";
import { now } from "../engine/clock";
import { SaveFileError } from "../world/save";
import type { WorkerRequest, WorkerResponse } from "./protocol";

/** Runs generation and file loading off the main thread so the page never freezes. */
/** Typed by hand: the DOM and WebWorker type libraries cannot both be loaded in one project. */
const scope = self as unknown as {
  postMessage(message: WorkerResponse, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

function reply(message: WorkerResponse, transfer: Transferable[] = []): void {
  scope.postMessage(message, transfer);
}

scope.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.kind === "generate") {
      const result = generateWorld(request.seed, request.settings, {
        onProgress: (progress) => reply({ id: request.id, kind: "progress", event: progress }),
      });
      const { offsets, vertices } = result.polygons;
      reply({ id: request.id, kind: "done", ...result }, [offsets.buffer, vertices.buffer]);
    } else {
      const start = now();
      const opened = openWorld(request.text);
      const ms = now() - start;
      const { offsets, vertices } = opened.polygons;
      reply(
        { id: request.id, kind: "done", ...opened, timings: [{ id: "open", label: "Open file", ms }], totalMs: ms },
        [offsets.buffer, vertices.buffer],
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
