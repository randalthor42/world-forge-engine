import { z } from "zod";
import { IssueFormatter, seedSchema, settingsSchema } from "./settings";
import { LAYERS, isLayer, type Feature, type Layer, type LayerCell, type MeshCell, type World } from "./types";

/**
 * Save file format.
 *
 * Data is stored column by column (all x values, then all y values, ...) to
 * keep files small. Layers are stored by name, so a world with more layers
 * adds keys beside `surface` instead of changing its shape.
 *
 * To change the format: bump SAVE_VERSION, write the new schema, and register
 * a migration from the previous version in `SaveMigrations.standard()`. Old
 * files then upgrade one version at a time when they are opened.
 */
export const SAVE_FORMAT = "world-forge-world";
export const SAVE_VERSION = 1;

const finite = z.number().refine(Number.isFinite, { error: "must be a finite number" });
const unit = finite.refine((v) => v >= 0 && v <= 1, { error: "must be between 0 and 1" });
const index = z.number().int().nonnegative();
const flag = z.union([z.literal(0), z.literal(1)]);

const layerSchema = z.strictObject({
  exists: z.array(flag),
  height: z.array(unit),
  moisture: z.array(unit),
  tags: z.array(z.array(z.string())),
  owner: z.array(z.record(z.string(), z.string())),
});

const featureSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string(),
  type: z.string().min(1),
  layer: z.string().refine(isLayer, { error: `layer must be one of: ${LAYERS.join(", ")}` }),
  cells: z.array(index),
});

const saveSchemaV1 = z.strictObject({
  format: z.literal(SAVE_FORMAT),
  version: z.literal(1),
  seed: seedSchema,
  settings: settingsSchema,
  width: finite.refine((v) => v > 0, { error: "must be positive" }),
  height: finite.refine((v) => v > 0, { error: "must be positive" }),
  seaLevel: unit,
  mesh: z.strictObject({
    x: z.array(finite),
    y: z.array(finite),
    neighbours: z.array(z.array(index)),
    isEdge: z.array(flag),
  }),
  layers: z.record(z.string(), layerSchema),
  features: z.array(featureSchema),
});

export type SaveFile = z.infer<typeof saveSchemaV1>;
type SavedLayer = z.infer<typeof layerSchema>;

/** Turns a save file of version N into version N + 1. */
export type Migration = (old: Record<string, unknown>) => Record<string, unknown>;

export class SaveFileError extends Error {
  constructor(readonly problems: string[]) {
    super(`This file can't be opened: ${problems.join("; ")}`);
    this.name = "SaveFileError";
  }
}

/** The chain of upgrades that brings an old save file up to the current version. */
export class SaveMigrations {
  private readonly steps = new Map<number, Migration>();

  constructor(readonly currentVersion = SAVE_VERSION) {}

  /** The upgrades this app ships with. Empty while there is only one version. */
  static standard(): SaveMigrations {
    return new SaveMigrations();
  }

  /** Register the upgrade from `fromVersion` to `fromVersion + 1`. */
  register(fromVersion: number, migration: Migration): this {
    if (this.steps.has(fromVersion)) throw new Error(`An upgrade from format ${fromVersion} is already registered`);
    this.steps.set(fromVersion, migration);
    return this;
  }

  upgrade(data: Record<string, unknown>): Record<string, unknown> {
    let version = data.version;
    if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
      throw new SaveFileError(["its format version is missing or not a whole number"]);
    }
    if (version > this.currentVersion) {
      throw new SaveFileError([
        `it was saved by a newer version (format ${version}); this app reads up to format ${this.currentVersion}`,
      ]);
    }
    let current = data;
    while (version < this.currentVersion) {
      const step = this.steps.get(version);
      if (!step) throw new SaveFileError([`there is no upgrade from format ${version}`]);
      current = { ...step(current), version: version + 1 };
      version += 1;
    }
    return current;
  }
}

/** Checks the parts of a save file a schema cannot: matching lengths, two-way neighbours, valid references. */
export class SaveConsistencyCheck {
  constructor(private readonly limit = 6) {}

  check(save: SaveFile): string[] {
    const problems: string[] = [];
    const add = (msg: string) => {
      if (problems.length < this.limit) problems.push(msg);
    };
    this.checkShape(save, add);
    if (problems.length > 0) return problems;
    this.checkNeighbours(save, add);
    this.checkFeatures(save, add);
    return problems;
  }

  private checkShape(save: SaveFile, add: (msg: string) => void): void {
    const n = save.mesh.x.length;
    if (n < 3) add("the mesh has fewer than 3 cells");
    for (const key of ["y", "neighbours", "isEdge"] as const) {
      if (save.mesh[key].length !== n) add(`mesh.${key} has ${save.mesh[key].length} entries but mesh.x has ${n}`);
    }
    for (const name of Object.keys(save.layers)) {
      if (!isLayer(name)) add(`unknown layer "${name}" (known: ${LAYERS.join(", ")})`);
    }
    for (const name of LAYERS) {
      const layer = save.layers[name];
      if (!layer) {
        add(`the ${name} layer is missing`);
        continue;
      }
      for (const key of ["exists", "height", "moisture", "tags", "owner"] as const) {
        if (layer[key].length !== n) {
          add(`layers.${name}.${key} has ${layer[key].length} entries but the mesh has ${n} cells`);
        }
      }
    }
  }

  private checkNeighbours(save: SaveFile, add: (msg: string) => void): void {
    const neighbours = save.mesh.neighbours;
    const n = neighbours.length;
    for (let a = 0; a < n; a++) {
      for (const b of neighbours[a]!) {
        if (b >= n) add(`cell ${a} lists neighbour ${b}, but there are only ${n} cells`);
        else if (b === a) add(`cell ${a} lists itself as a neighbour`);
        else if (!neighbours[b]!.includes(a))
          add(`cell ${a} borders cell ${b}, but cell ${b} does not border cell ${a}`);
      }
    }
  }

  private checkFeatures(save: SaveFile, add: (msg: string) => void): void {
    const n = save.mesh.x.length;
    const ids = new Set<string>();
    save.features.forEach((f, i) => {
      if (ids.has(f.id)) add(`features.${i}: duplicate feature id "${f.id}"`);
      ids.add(f.id);
      if (f.cells.some((c) => c >= n)) add(`features.${i}: "${f.id}" refers to a cell that does not exist`);
    });
  }
}

/** Turns a world into text and back. Another save format or version is another codec. */
export interface WorldCodec {
  toText(world: World): string;
  /** Throws SaveFileError with readable problems when the text is not a valid world. */
  fromText(text: string): World;
}

/**
 * Converts worlds to and from save files. Parsing goes: JSON, format check,
 * upgrade to the current version, schema check, consistency check, then the
 * world. Every failure becomes a SaveFileError with readable problems.
 */
export class WorldSerializer implements WorldCodec {
  private readonly formatter = new IssueFormatter(true);

  constructor(
    private readonly migrations: SaveMigrations = SaveMigrations.standard(),
    private readonly consistency: SaveConsistencyCheck = new SaveConsistencyCheck(),
  ) {}

  toSave(world: World): SaveFile {
    const layers: Record<string, SavedLayer> = {};
    for (const name of Object.keys(world.layers) as Layer[]) {
      const cells = world.layers[name];
      layers[name] = {
        exists: cells.map((c) => (c.exists ? 1 : 0)),
        height: cells.map((c) => c.height),
        moisture: cells.map((c) => c.moisture),
        tags: cells.map((c) => [...c.tags].sort()),
        owner: cells.map((c) => ({ ...c.owner })),
      };
    }
    return {
      format: SAVE_FORMAT,
      version: SAVE_VERSION,
      seed: world.seed,
      settings: { ...world.settings },
      width: world.width,
      height: world.height,
      seaLevel: world.seaLevel,
      mesh: {
        x: world.mesh.map((c) => c.x),
        y: world.mesh.map((c) => c.y),
        neighbours: world.mesh.map((c) => [...c.neighbours]),
        isEdge: world.mesh.map((c) => (c.isEdge ? 1 : 0)),
      },
      layers,
      features: [...world.features.values()].map((f) => ({ ...f, cells: [...f.cells] })),
    };
  }

  toText(world: World): string {
    return JSON.stringify(this.toSave(world));
  }

  fromText(text: string): World {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (err) {
      throw new SaveFileError([`it is not valid JSON (${(err as Error).message})`]);
    }
    return this.fromSave(raw);
  }

  fromSave(raw: unknown): World {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      throw new SaveFileError(["it is not a World Forge save file (expected a JSON object)"]);
    }
    const data = raw as Record<string, unknown>;
    if (data.format !== SAVE_FORMAT) {
      throw new SaveFileError([`it is not a World Forge save file (format should be "${SAVE_FORMAT}")`]);
    }
    const parsed = saveSchemaV1.safeParse(this.migrations.upgrade(data));
    if (!parsed.success) throw new SaveFileError(this.formatter.format(parsed.error));
    const save = parsed.data;
    const problems = this.consistency.check(save);
    if (problems.length > 0) throw new SaveFileError(problems);
    return this.toWorld(save);
  }

  private toWorld(save: SaveFile): World {
    const mesh: MeshCell[] = save.mesh.x.map((x, id) => ({
      id,
      x,
      y: save.mesh.y[id]!,
      neighbours: save.mesh.neighbours[id]!,
      isEdge: save.mesh.isEdge[id] === 1,
    }));
    const layers = {} as Record<Layer, LayerCell[]>;
    for (const name of LAYERS) {
      const layer = save.layers[name]!;
      layers[name] = layer.height.map((height, i) => ({
        exists: layer.exists[i] === 1,
        height,
        moisture: layer.moisture[i]!,
        tags: new Set(layer.tags[i]),
        owner: { ...layer.owner[i] },
      }));
    }
    const features = new Map<string, Feature>();
    for (const f of save.features) features.set(f.id, { ...f, layer: f.layer as Layer });
    return {
      seed: save.seed,
      settings: save.settings,
      width: save.width,
      height: save.height,
      seaLevel: save.seaLevel,
      mesh,
      layers,
      features,
    };
  }
}
