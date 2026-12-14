import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/** The engine and world model must take all randomness from the seed and run without a browser. */
const ROOTS = ["src/engine", "src/world"];
const BANNED: Array<[RegExp, string]> = [
  [/Math\.random/, "Math.random (use createRng)"],
  [/\bwindow\./, "window"],
  [/\bdocument\./, "document"],
  [/\blocalStorage\b/, "localStorage"],
  [/from ["'](three|node:[^"']+)["']/, "browser or Node-only imports"],
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".ts") ? [path] : [];
  });
}

describe("engine purity", () => {
  it.each(ROOTS)("%s has no unseeded randomness or browser code", (root) => {
    const found: string[] = [];
    for (const file of files(root)) {
      const code = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      for (const [pattern, what] of BANNED) if (pattern.test(code)) found.push(`${relative(".", file)}: ${what}`);
    }
    expect(found).toEqual([]);
  });
});
