import type { ProgressEvent } from "../engine/pipeline";
import type { WorldSettings } from "../world/types";
import type { WorldPayload, WorkerRequest, WorkerResponse } from "./protocol";

export class TaskError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join("; "));
  }
}

export class CancelledError extends Error {
  constructor() {
    super("Replaced by a newer request");
  }
}

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

interface Pending {
  id: number;
  resolve: (value: WorldPayload) => void;
  reject: (reason: Error) => void;
  onProgress: ((event: ProgressEvent) => void) | undefined;
}

/**
 * Talks to the generation worker. Only one job runs at a time: starting a new
 * one stops the old worker, so a slow 50,000-cell map never blocks a new seed.
 */
/** Where the app gets worlds from: generated from a seed or opened from a save file. */
export interface WorldSource {
  generate(seed: string, settings: WorldSettings, onProgress?: (event: ProgressEvent) => void): Promise<WorldPayload>;
  open(text: string): Promise<WorldPayload>;
}

export class GenerationClient implements WorldSource {
  private worker: Worker | null = null;
  private pending: Pending | null = null;
  private nextId = 1;

  generate(seed: string, settings: WorldSettings, onProgress?: (event: ProgressEvent) => void): Promise<WorldPayload> {
    return this.run({ kind: "generate", seed, settings }, onProgress);
  }

  open(text: string): Promise<WorldPayload> {
    return this.run({ kind: "open", text }, undefined);
  }

  get busy(): boolean {
    return this.pending !== null;
  }

  private run(
    request: DistributiveOmit<WorkerRequest, "id">,
    onProgress?: (event: ProgressEvent) => void,
  ): Promise<WorldPayload> {
    if (this.pending) {
      this.pending.reject(new CancelledError());
      this.pending = null;
      this.worker?.terminate();
      this.worker = null;
    }
    const worker = this.ensureWorker();
    const id = this.nextId++;
    return new Promise<WorldPayload>((resolve, reject) => {
      this.pending = { id, resolve, reject, onProgress };
      worker.postMessage({ ...request, id } as WorkerRequest);
    });
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL("./generation.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => this.handle(event.data);
    worker.onerror = (event) => {
      event.preventDefault();
      const pending = this.pending;
      this.pending = null;
      this.worker?.terminate();
      this.worker = null;
      pending?.reject(new TaskError([`The generator stopped unexpectedly: ${event.message || "unknown error"}`]));
    };
    this.worker = worker;
    return worker;
  }

  private handle(message: WorkerResponse): void {
    const pending = this.pending;
    if (!pending || pending.id !== message.id) return;
    if (message.kind === "progress") {
      pending.onProgress?.(message.event);
      return;
    }
    this.pending = null;
    if (message.kind === "error") pending.reject(new TaskError(message.problems));
    else {
      const { id, kind, ...loaded } = message;
      pending.resolve(loaded);
    }
  }
}
