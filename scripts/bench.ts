/**
 * Time world generation at 10,000 and 50,000 cells.
 *
 *   npm run bench              (5 runs per size after a warm-up)
 *   npm run bench -- --runs 10
 */
import { WorldGenerator } from "../src/engine/world-generator";
import { defaultSettings } from "../src/world/settings";
import { numberArg, readArgs } from "./cli-args";

const args = readArgs(process.argv.slice(2));
const runs = Math.max(1, Math.floor(numberArg(args, "runs", 5)));
const sizes = [10_000, 50_000];

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const generator = new WorldGenerator();
console.log(`Node ${process.version}, ${runs} timed run(s) per size, times in ms (median / best)\n`);
for (const cells of sizes) {
  const settings = { ...defaultSettings(), cells };
  generator.generate("bench-warmup", settings);
  const perStep = new Map<string, number[]>();
  const totals: number[] = [];
  for (let r = 0; r < runs; r++) {
    const result = generator.generate(`bench-${r}`, settings);
    totals.push(result.totalMs);
    for (const t of result.timings) perStep.set(t.label, [...(perStep.get(t.label) ?? []), t.ms]);
  }
  console.log(`${cells.toLocaleString("en-US")} cells`);
  for (const [label, times] of perStep) {
    console.log(
      `  ${label.padEnd(10)} ${median(times).toFixed(1).padStart(8)} / ${Math.min(...times)
        .toFixed(1)
        .padStart(8)}`,
    );
  }
  console.log(
    `  ${"Total".padEnd(10)} ${median(totals).toFixed(1).padStart(8)} / ${Math.min(...totals)
      .toFixed(1)
      .padStart(8)}\n`,
  );
}
