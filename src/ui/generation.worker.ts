import { SystemClock } from "../engine/clock";
import { WorldGenerator } from "../engine/world-generator";
import { WorldLoader } from "../engine/world-loader";
import type { WorkerRequest, WorkerResponse } from "./protocol";
import { WorkerHost } from "./worker-host";

/**
 * Worker entry point: wires a WorkerHost to the worker's message channel.
 * The scope is typed by hand because the DOM and WebWorker type libraries
 * cannot both be loaded in one project.
 */
const scope = self as unknown as {
  postMessage(message: WorkerResponse, transfer: Transferable[]): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

const host = new WorkerHost(new WorldGenerator(), new WorldLoader(), new SystemClock(), (message, transfer = []) =>
  scope.postMessage(message, transfer),
);

scope.onmessage = (event) => host.handle(event.data);
