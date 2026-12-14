/**
 * Generate a world to a JSON file without opening the app.
 *
 *   npm run generate -- --seed misty-vale --cells 20000 --sea-level 0.42 --roughness 0.6 --out worlds/misty.json
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { GenerationError, WorldGenerator } from "../src/engine/world-generator";
import { WorldSerializer } from "../src/world/save";
import { defaultSettings, SeedNamer } from "../src/world/settings";
import { numberArg, readArgs } from "./cli-args";

const USAGE = `Usage: npm run generate -- [--seed TEXT] [--cells N] [--sea-level X] [--roughness X] [--out FILE] [--quiet]`;

function main(): number {
  let args: Map<string, string>;
  try {
    args = readArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`${(err as Error).message}\n${USAGE}`);
    return 2;
  }
  if (args.has("help")) {
    console.log(USAGE);
    return 0;
  }
  const quiet = args.has("quiet");
  const defaults = defaultSettings();
  let settings;
  try {
    settings = {
      cells: numberArg(args, "cells", defaults.cells),
      seaLevel: numberArg(args, "sea-level", defaults.seaLevel),
      roughness: numberArg(args, "roughness", defaults.roughness),
    };
  } catch (err) {
    console.error((err as Error).message);
    return 2;
  }
  /** The CLI is outside the engine, so it may pick a random seed when none is given. */
  const seed = args.get("seed") ?? new SeedNamer(Math.random).next();
  const out = args.get("out") ?? `worlds/${seed.replace(/[^a-zA-Z0-9._-]+/g, "_")}.json`;

  try {
    const result = new WorldGenerator().generate(seed, settings, {
      onProgress: (e) => {
        if (!quiet && e.done) console.log(`  ${e.label.padEnd(10)} ${e.ms!.toFixed(1).padStart(8)} ms`);
      },
    });
    const text = new WorldSerializer().toText(result.world);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, text);
    if (!quiet) {
      const surface = result.world.layers.surface;
      const land = surface.filter((c) => c.height >= result.world.seaLevel).length;
      console.log(`  ${"Total".padEnd(10)} ${result.totalMs.toFixed(1).padStart(8)} ms`);
      console.log(
        `Seed "${seed}": ${surface.length} cells, ${((100 * land) / surface.length).toFixed(1)}% land, ` +
          `${(text.length / 1024 / 1024).toFixed(2)} MB written to ${out}`,
      );
    }
    return 0;
  } catch (err) {
    if (err instanceof GenerationError) {
      console.error(`Cannot generate:\n${err.problems.map((p) => `  - ${p}`).join("\n")}`);
      return 1;
    }
    throw err;
  }
}

process.exitCode = main();
