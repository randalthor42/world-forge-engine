/**
 * Wall-clock time in milliseconds, for timings only. Never feed this into
 * generation: results must depend on the seed alone.
 */
const perf = (globalThis as { performance?: { now(): number } }).performance;

export const now: () => number = perf ? () => perf.now() : () => Date.now();
