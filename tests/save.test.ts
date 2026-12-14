import { describe, expect, it } from "vitest";
import { WorldLoader } from "../src/engine/world-loader";
import { SAVE_FORMAT, SAVE_VERSION, SaveFileError, SaveMigrations } from "../src/world/save";
import { serializer, smallWorld } from "./helpers";

const loader = new WorldLoader();
const worldToText = (w: Parameters<typeof serializer.toText>[0]) => serializer.toText(w);
const worldFromText = (text: string) => serializer.fromText(text);
const openWorld = (text: string) => loader.load(text);

function problemsOf(fn: () => unknown): string[] {
  try {
    fn();
  } catch (err) {
    if (err instanceof SaveFileError) return err.problems;
    throw err;
  }
  throw new Error("expected the file to be rejected");
}

describe("save files", () => {
  const { world, polygons } = smallWorld("save-me");

  it("load back unchanged", () => {
    const loaded = worldFromText(worldToText(world));
    expect(loaded).toEqual(world);
    expect(worldToText(loaded)).toBe(worldToText(world));
  });

  it("keep tags, owners and features", () => {
    const copy = worldFromText(worldToText(world));
    copy.layers.surface[5]!.tags.add("coast");
    copy.layers.surface[5]!.owner.biome = "forest-1";
    copy.features.set("forest-1", {
      id: "forest-1",
      name: "Greywood",
      type: "forest",
      layer: "surface",
      cells: [5, 6],
    });
    const again = worldFromText(worldToText(copy));
    expect(again).toEqual(copy);
    expect(again.layers.surface[5]!.tags.has("coast")).toBe(true);
    expect(again.features.get("forest-1")?.name).toBe("Greywood");
  });

  it("rebuild the same cell outlines when opened", () => {
    const opened = openWorld(worldToText(world));
    expect(Array.from(opened.polygons.offsets)).toEqual(Array.from(polygons.offsets));
    expect(Array.from(opened.polygons.vertices)).toEqual(Array.from(polygons.vertices));
  });

  it("carry a format name and version", () => {
    const save = serializer.toSave(world);
    expect(save.format).toBe(SAVE_FORMAT);
    expect(save.version).toBe(SAVE_VERSION);
  });

  describe("rejects broken files with a message", () => {
    const good = () => JSON.parse(worldToText(world)) as Record<string, any>;
    const reject = (data: unknown) => problemsOf(() => worldFromText(JSON.stringify(data))).join(" | ");

    it("that are not JSON", () => {
      expect(problemsOf(() => worldFromText("{ not json"))[0]).toMatch(/not valid JSON/);
      expect(problemsOf(() => worldFromText(""))[0]).toMatch(/not valid JSON/);
    });

    it("that are some other JSON", () => {
      expect(reject([1, 2, 3])).toMatch(/not a World Forge save file/);
      expect(reject({ hello: "world" })).toMatch(/not a World Forge save file/);
    });

    it("with missing parts, saying what is missing", () => {
      const msg = reject({ format: SAVE_FORMAT, version: SAVE_VERSION, seed: "x" });
      expect(msg).toContain("settings: is missing");
      expect(msg).toContain("mesh: is missing");
    });

    it("from a newer or unknown version", () => {
      expect(reject({ ...good(), version: SAVE_VERSION + 1 })).toMatch(/newer version/);
      expect(reject({ ...good(), version: "one" })).toMatch(/version/);
    });

    it("with settings outside their limits", () => {
      const data = good();
      data.settings.seaLevel = 0.95;
      expect(reject(data)).toContain("Sea level must be between 0.2 and 0.7");
    });

    it("with mismatched column lengths", () => {
      const data = good();
      data.layers.surface.height.pop();
      expect(reject(data)).toMatch(/layers\.surface\.height has \d+ entries/);
    });

    it("with one-way or impossible neighbours", () => {
      const oneWay = good();
      const a = 10;
      const b = oneWay.mesh.neighbours[a][0];
      oneWay.mesh.neighbours[b] = oneWay.mesh.neighbours[b].filter((x: number) => x !== a);
      expect(reject(oneWay)).toContain(`cell ${a} borders cell ${b}, but cell ${b} does not border cell ${a}`);

      const outOfRange = good();
      outOfRange.mesh.neighbours[0].push(999_999);
      expect(reject(outOfRange)).toMatch(/neighbour 999999/);
    });

    it("with values out of range or the wrong type", () => {
      const data = good();
      data.layers.surface.height[3] = 1.5;
      data.mesh.x[2] = "far";
      const msg = reject(data);
      expect(msg).toContain("layers.surface.height.3: must be between 0 and 1");
      expect(msg).toMatch(/mesh\.x\.2/);
    });

    it("with a missing or unknown layer", () => {
      const missing = good();
      delete missing.layers.surface;
      expect(reject(missing)).toContain("the surface layer is missing");
      const unknown = good();
      unknown.layers.sky = unknown.layers.surface;
      expect(reject(unknown)).toContain('unknown layer "sky"');
    });

    it("with features that point nowhere", () => {
      const data = good();
      data.features = [{ id: "f", name: "Lost", type: "forest", layer: "surface", cells: [123_456] }];
      expect(reject(data)).toMatch(/refers to a cell that does not exist/);
    });

    it("whose neighbours do not match their positions", () => {
      const data = good();
      [data.mesh.x[0], data.mesh.x[500]] = [data.mesh.x[500], data.mesh.x[0]];
      [data.mesh.y[0], data.mesh.y[500]] = [data.mesh.y[500], data.mesh.y[0]];
      expect(problemsOf(() => openWorld(JSON.stringify(data))).join()).toMatch(/do not match its position/);
    });
  });

  describe("migrations", () => {
    it("upgrade an old file one version at a time", () => {
      const migrations = new SaveMigrations(3)
        .register(1, (old) => ({ ...old, notes: [] }))
        .register(2, (old) => ({ ...old, notes: [...(old.notes as string[]), "upgraded"] }));
      expect(migrations.upgrade({ version: 1, seed: "x" })).toEqual({ version: 3, seed: "x", notes: ["upgraded"] });
    });

    it("report a missing upgrade and refuse duplicates", () => {
      const migrations = new SaveMigrations(3).register(1, (old) => old);
      expect(() => migrations.upgrade({ version: 1 })).toThrow(/no upgrade from format 2/);
      expect(() => migrations.register(1, (old) => old)).toThrow(/already registered/);
    });
  });
});
