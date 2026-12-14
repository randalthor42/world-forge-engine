import { generateWorld } from "../src/engine/generate";
import { defaultSettings } from "../src/world/settings";
import type { WorldSettings } from "../src/world/types";

/** A small world keeps tests quick; pass `cells` to change the size. */
export function smallWorld(seed = "test-seed", overrides: Partial<WorldSettings> = {}) {
  return generateWorld(seed, { ...defaultSettings(), cells: 2_000, ...overrides });
}
