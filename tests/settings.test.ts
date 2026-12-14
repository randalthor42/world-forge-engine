import { describe, expect, it } from "vitest";
import { defaultSettings, SeedNamer, SETTINGS, WorldInputValidator } from "../src/world/settings";
import { RandomStreams } from "../src/engine/random";

const validator = new WorldInputValidator();
const validateSettings = (input: unknown) => validator.settings(input);
const validateSeed = (input: unknown) => validator.seed(input);

describe("settings", () => {
  it("accepts the defaults, which sit inside their limits", () => {
    expect(validateSettings(defaultSettings())).toEqual({ ok: true, value: defaultSettings() });
    for (const spec of Object.values(SETTINGS)) {
      expect(spec.default).toBeGreaterThanOrEqual(spec.min);
      expect(spec.default).toBeLessThanOrEqual(spec.max);
    }
  });

  it("accepts the exact limits", () => {
    expect(validateSettings({ cells: 1_000, seaLevel: 0.2, roughness: 0 }).ok).toBe(true);
    expect(validateSettings({ cells: 50_000, seaLevel: 0.7, roughness: 1 }).ok).toBe(true);
  });

  it.each([
    [{ cells: 999 }, "Map size (cells) must be between 1000 and 50000 (got 999)"],
    [{ cells: 50_001 }, "Map size (cells) must be between 1000 and 50000 (got 50001)"],
    [{ cells: 10_000.5 }, "Map size (cells) must be a whole number"],
    [{ seaLevel: 0.75 }, "Sea level must be between 0.2 and 0.7 (got 0.75)"],
    [{ roughness: Number.NaN }, "Roughness must be a number"],
    [{ roughness: "high" }, "Roughness must be a number"],
  ])("rejects %j with a clear message", (patch, message) => {
    const result = validateSettings({ ...defaultSettings(), ...patch });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toContain(message);
  });

  it("rejects missing and unknown fields", () => {
    const missing = validateSettings({ cells: 10_000, seaLevel: 0.4 });
    expect(missing.ok).toBe(false);
    const extra = validateSettings({ ...defaultSettings(), mountains: 3 });
    expect(extra.ok).toBe(false);
    if (!extra.ok) expect(extra.errors.join()).toContain("mountains");
  });

  it("checks seeds", () => {
    expect(validateSeed("  misty vale ")).toEqual({ ok: true, value: "misty vale" });
    expect(validateSeed("").ok).toBe(false);
    expect(validateSeed("x".repeat(65)).ok).toBe(false);
    expect(validateSeed(42).ok).toBe(false);
  });

  it("makes valid, repeatable seed names from a random source", () => {
    const seed = new SeedNamer(new RandomStreams("names").stream()).next();
    expect(seed).toBe(new SeedNamer(new RandomStreams("names").stream()).next());
    expect(validateSeed(seed).ok).toBe(true);
  });
});
