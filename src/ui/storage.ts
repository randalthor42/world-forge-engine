import { WorldInputValidator, type InputChecker } from "../world/settings";
import type { WorldSettings } from "../world/types";

/** The part of the browser's Storage this app uses, so tests can pass an in-memory one. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface Remembered {
  seed: string;
  settings: WorldSettings;
}

/** Keeps the last seed and settings between visits. */
export interface SettingsStore {
  load(): Remembered | null;
  save(value: Remembered): void;
}

/** Remembers the last seed and settings between visits. Anything invalid in storage is ignored. */
export class SettingsMemory implements SettingsStore {
  private static readonly KEY = "world-forge:last";

  constructor(
    private readonly store: KeyValueStore,
    private readonly validator: InputChecker = new WorldInputValidator(),
  ) {}

  load(): Remembered | null {
    try {
      const raw = this.store.getItem(SettingsMemory.KEY);
      if (!raw) return null;
      const data = JSON.parse(raw) as { seed?: unknown; settings?: unknown };
      const checked = this.validator.check(data.seed, data.settings);
      return checked.ok ? checked.value : null;
    } catch {
      return null;
    }
  }

  save(value: Remembered): void {
    try {
      this.store.setItem(SettingsMemory.KEY, JSON.stringify(value));
    } catch {
      /** Storage can be full or disabled; remembering is a convenience, not a requirement. */
    }
  }
}
