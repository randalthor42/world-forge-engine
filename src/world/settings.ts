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

/**
 * Turn zod issues into short sentences a user can act on.
 * With `showPath`, each line starts with where the problem is (useful for files).
 */
export function describeIssues(error: z.ZodError, showPath = true, limit = 6): string[] {
  const lines = error.issues.slice(0, limit).map((issue) => {
    const path = issue.path.join(".");
    const message =
      issue.code === "unrecognized_keys"
        ? `unknown field${issue.keys.length > 1 ? "s" : ""} ${issue.keys.join(", ")}`
        : issue.code === "invalid_type" && issue.message.endsWith("received undefined")
          ? "is missing"
          : issue.message;
    return showPath && path ? `${path}: ${message}` : message;
  });
  if (error.issues.length > limit)
    lines.push(`…and ${error.issues.length - limit} more problem${error.issues.length - limit > 1 ? "s" : ""}`);
  return lines;
}

export function validateSettings(input: unknown): Validated<WorldSettings> {
  const result = settingsSchema.safeParse(input);
  return result.success ? { ok: true, value: result.data } : { ok: false, errors: describeIssues(result.error, false) };
}

export function validateSeed(input: unknown): Validated<string> {
  const result = seedSchema.safeParse(input);
  return result.success ? { ok: true, value: result.data } : { ok: false, errors: describeIssues(result.error, false) };
}

/** A friendly random seed made from the given random source (never Math.random in the engine). */
export function makeSeed(random: () => number): string {
  const words = [
    "amber",
    "ash",
    "brine",
    "cinder",
    "dusk",
    "ember",
    "fen",
    "frost",
    "gale",
    "glen",
    "haze",
    "iron",
    "moss",
    "mist",
    "oak",
    "rune",
    "shale",
    "storm",
    "thorn",
    "vale",
  ];
  const pick = () => words[Math.floor(random() * words.length)] ?? "vale";
  return `${pick()}-${pick()}-${Math.floor(random() * 9000) + 1000}`;
}
