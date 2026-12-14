import { validateSeed, validateSettings } from "../world/settings";
import type { WorldSettings } from "../world/types";

const KEY = "world-forge:last";

export interface Remembered {
  seed: string;
  settings: WorldSettings;
}

/** The last seed and settings, or null if nothing valid is stored. */
export function loadRemembered(storage: Storage = localStorage): Remembered | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { seed?: unknown; settings?: unknown };
    const seed = validateSeed(data.seed);
    const settings = validateSettings(data.settings);
    return seed.ok && settings.ok ? { seed: seed.value, settings: settings.value } : null;
  } catch {
    return null;
  }
}

export function saveRemembered(value: Remembered, storage: Storage = localStorage): void {
  try {
    storage.setItem(KEY, JSON.stringify(value));
  } catch {
    /** Storage can be full or disabled; remembering is a convenience, not a requirement. */
  }
}
