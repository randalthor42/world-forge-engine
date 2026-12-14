/**
 * A source of wall-clock time in milliseconds, used for timings only.
 * Generation results must never depend on it.
 */
export interface Clock {
  now(): number;
}

/** The real clock: `performance.now()` where it exists, `Date.now()` otherwise. */
export class SystemClock implements Clock {
  private readonly perf = (globalThis as { performance?: { now(): number } }).performance;

  now(): number {
    return this.perf ? this.perf.now() : Date.now();
  }
}
