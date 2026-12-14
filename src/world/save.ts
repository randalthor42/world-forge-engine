import { z } from "zod";
import { describeIssues, seedSchema, settingsSchema } from "./settings";
import { LAYERS, isLayer, type Feature, type Layer, type LayerCell, type MeshCell, type World } from "./types";

/**
 * Save file format.
 *
 * Data is stored column by column (all x values, then all y values, ...) to
 * keep files small. Layers are stored by name, so a world with more layers
 * adds keys beside `surface` instead of changing its shape.
 *
 * To change the format: bump SAVE_VERSION, write the new schema, and add a
 * migration from the previous version to MIGRATIONS. Old files then upgrade
 * step by step when they are opened.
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

/** Upgrades from version N to N + 1. Empty while there is only one version. */
const MIGRATIONS: Record<number, (old: Record<string, unknown>) => Record<string, unknown>> = {};

export class SaveFileError extends Error {
  constructor(readonly problems: string[]) {
    super(`This file can't be opened: ${problems.join("; ")}`);
    this.name = "SaveFileError";
  }
}

export function worldToSave(world: World): SaveFile {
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

export function worldToText(world: World): string {
  return JSON.stringify(worldToSave(world));
}

/** Parse, upgrade and check a save file. Throws SaveFileError with readable problems. */
export function worldFromText(text: string): World {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new SaveFileError([`it is not valid JSON (${(err as Error).message})`]);
  }
  return worldFromSave(raw);
}

export function worldFromSave(raw: unknown): World {
  const data = upgrade(raw);
  const parsed = saveSchemaV1.safeParse(data);
  if (!parsed.success) throw new SaveFileError(describeIssues(parsed.error));
  const save = parsed.data;
  const problems = checkConsistency(save);
  if (problems.length > 0) throw new SaveFileError(problems);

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

function upgrade(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new SaveFileError(["it is not a World Forge save file (expected a JSON object)"]);
  }
  let data = raw as Record<string, unknown>;
  if (data.format !== SAVE_FORMAT) {
    throw new SaveFileError([`it is not a World Forge save file (format should be "${SAVE_FORMAT}")`]);
  }
  let version = data.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    throw new SaveFileError(["its format version is missing or not a whole number"]);
  }
  if (version > SAVE_VERSION) {
    throw new SaveFileError([
      `it was saved by a newer version (format ${version}); this app reads up to format ${SAVE_VERSION}`,
    ]);
  }
  while (version < SAVE_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) throw new SaveFileError([`there is no upgrade from format ${version}`]);
    data = step(data);
    version += 1;
  }
  return data;
}

function checkConsistency(save: SaveFile): string[] {
  const problems: string[] = [];
  const n = save.mesh.x.length;
  const add = (msg: string) => {
    if (problems.length < 6) problems.push(msg);
  };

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
      if (layer[key].length !== n)
        add(`layers.${name}.${key} has ${layer[key].length} entries but the mesh has ${n} cells`);
    }
  }
  if (problems.length > 0) return problems;

  const neighbours = save.mesh.neighbours;
  for (let a = 0; a < n; a++) {
    for (const b of neighbours[a]!) {
      if (b >= n) add(`cell ${a} lists neighbour ${b}, but there are only ${n} cells`);
      else if (b === a) add(`cell ${a} lists itself as a neighbour`);
      else if (!neighbours[b]!.includes(a)) add(`cell ${a} borders cell ${b}, but cell ${b} does not border cell ${a}`);
    }
  }

  const ids = new Set<string>();
  save.features.forEach((f, i) => {
    if (ids.has(f.id)) add(`features.${i}: duplicate feature id "${f.id}"`);
    ids.add(f.id);
    if (f.cells.some((c) => c >= n)) add(`features.${i}: "${f.id}" refers to a cell that does not exist`);
  });
  return problems;
}
