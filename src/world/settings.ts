import { z } from "zod";
import type { WorldSettings } from "./types";

/** A user-tunable number with a default and hard limits. */
export interface SettingSpec {
  label: string;
  default: number;
  min: number;
  max: number;
  step: number;
  integer: boolean;
  help: string;
}

export const SETTINGS: Record<keyof WorldSettings, SettingSpec> = {
  cells: {
    label: "Map size (cells)",
    default: 10_000,
    min: 1_000,
    max: 50_000,
    step: 1_000,
    integer: true,
    help: "How many cells the map is cut into. More cells give finer detail and slower generation.",
  },
  seaLevel: {
    label: "Sea level",
    default: 0.4,
    min: 0.2,
    max: 0.7,
    step: 0.01,
    integer: false,
    help: "Cells below this height are water.",
  },
  roughness: {
    label: "Roughness",
    default: 0.5,
    min: 0,
    max: 1,
    step: 0.05,
    integer: false,
    help: "How broken the coastlines and terrain are.",
  },
};

export const SETTING_KEYS = Object.keys(SETTINGS) as Array<keyof WorldSettings>;

export const SEED_MAX_LENGTH = 64;

function settingSchema(key: keyof WorldSettings) {
  const spec = SETTINGS[key];
  const range = `between ${spec.min} and ${spec.max}`;
  let schema = z.number({ error: `${spec.label} must be a number` });
  if (spec.integer) schema = schema.int({ error: `${spec.label} must be a whole number` });
  return schema
    .min(spec.min, { error: (iss) => `${spec.label} must be ${range} (got ${String(iss.input)})` })
    .max(spec.max, { error: (iss) => `${spec.label} must be ${range} (got ${String(iss.input)})` });
}

export const settingsSchema = z.strictObject({
  cells: settingSchema("cells"),
  seaLevel: settingSchema("seaLevel"),
  roughness: settingSchema("roughness"),
});

export const seedSchema = z
  .string({ error: "Seed must be text" })
  .trim()
  .min(1, { error: "Seed must not be empty" })
  .max(SEED_MAX_LENGTH, { error: `Seed must be at most ${SEED_MAX_LENGTH} characters` });

export function defaultSettings(): WorldSettings {
  return {
    cells: SETTINGS.cells.default,
    seaLevel: SETTINGS.seaLevel.default,
    roughness: SETTINGS.roughness.default,
  };
}

export type Validated<T> = { ok: true; value: T } | { ok: false; errors: string[] };

/** Turns Zod issues into short sentences a user can act on. */
export class IssueFormatter {
  /**
   * @param showPath Start each line with where the problem is (useful for files).
   * @param limit How many problems to list before summarising the rest.
   */
  constructor(
    private readonly showPath = true,
    private readonly limit = 6,
  ) {}

  format(error: z.ZodError): string[] {
    const lines = error.issues.slice(0, this.limit).map((issue) => {
      const path = issue.path.join(".");
      const message =
        issue.code === "unrecognized_keys"
          ? `unknown field${issue.keys.length > 1 ? "s" : ""} ${issue.keys.join(", ")}`
          : issue.code === "invalid_type" && issue.message.endsWith("received undefined")
            ? "is missing"
            : issue.message;
      return this.showPath && path ? `${path}: ${message}` : message;
    });
    const rest = error.issues.length - this.limit;
    if (rest > 0) lines.push(`…and ${rest} more problem${rest > 1 ? "s" : ""}`);
    return lines;
  }
}

/** Checks a seed and settings together and lists every problem. */
export interface InputChecker {
  check(seed: unknown, settings: unknown): Validated<{ seed: string; settings: WorldSettings }>;
}

/** Checks a seed and settings typed by a user, read from storage or passed on the command line. */
export class WorldInputValidator implements InputChecker {
  private readonly formatter = new IssueFormatter(false);

  settings(input: unknown): Validated<WorldSettings> {
    return this.parse(settingsSchema, input);
  }

  seed(input: unknown): Validated<string> {
    return this.parse(seedSchema, input);
  }

  /** Both at once, with every problem listed. */
  check(seed: unknown, settings: unknown): Validated<{ seed: string; settings: WorldSettings }> {
    const s = this.seed(seed);
    const w = this.settings(settings);
    if (s.ok && w.ok) return { ok: true, value: { seed: s.value, settings: w.value } };
    return { ok: false, errors: [...(s.ok ? [] : s.errors), ...(w.ok ? [] : w.errors)] };
  }

  private parse<T>(schema: z.ZodType<T>, input: unknown): Validated<T> {
    const result = schema.safeParse(input);
    return result.success
      ? { ok: true, value: result.data }
      : { ok: false, errors: this.formatter.format(result.error) };
  }
}

const SEED_WORDS =
  "amber ash brine cinder dusk ember fen frost gale glen haze iron moss mist oak rune shale storm thorn vale".split(
    " ",
  );

/** Gives a new seed whenever one is needed. */
export interface SeedSource {
  next(): string;
}

/** Makes friendly seeds such as "frost-vale-4821" from a random source it is given. */
export class SeedNamer implements SeedSource {
  constructor(private readonly random: () => number) {}

  next(): string {
    const pick = () => SEED_WORDS[Math.floor(this.random() * SEED_WORDS.length)] ?? "vale";
    return `${pick()}-${pick()}-${Math.floor(this.random() * 9000) + 1000}`;
  }
}
