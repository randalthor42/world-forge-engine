import { WorldGenerator } from "../src/engine/world-generator";
import { WorldSerializer } from "../src/world/save";
import { defaultSettings } from "../src/world/settings";
import type { World, WorldSettings } from "../src/world/types";

export const generator = new WorldGenerator();
export const serializer = new WorldSerializer();

/** A small world keeps tests quick; pass `cells` to change the size. */
export function smallWorld(seed = "test-seed", overrides: Partial<WorldSettings> = {}) {
  return generator.generate(seed, { ...defaultSettings(), cells: 2_000, ...overrides });
}

export function asText(world: World): string {
  return serializer.toText(world);
}
