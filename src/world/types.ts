/**
 * The world model.
 *
 * Two things are kept apart on purpose:
 * - the **mesh** says where cells are and who their neighbours are;
 * - a **layer** says what is in those cells.
 *
 * Every layer shares the mesh, so `world.layers.surface[42]` is the same spot
 * on the map as `world.mesh[42]`. Only `surface` exists today; more layers are
 * added by extending `LAYERS`, not by changing the mesh.
 */

export const LAYERS = ["surface"] as const;
export type Layer = (typeof LAYERS)[number];

export interface MeshCell {
  id: number;
  x: number;
  y: number;
  neighbours: number[];
  isEdge: boolean;
}

export interface LayerCell {
  /** False means the cell has nothing on this layer (always true on surface). */
  exists: boolean;
  height: number;
  moisture: number;
  tags: Set<string>;
  /** Which feature owns this cell, per slot (landform, water, biome, ...). */
  owner: Record<string, string>;
}

/** A named thing on the map with a stable ID, so notes can attach to it later. */
export interface Feature {
  id: string;
  name: string;
  type: string;
  layer: Layer;
  cells: number[];
}

export interface WorldSettings {
  /** Requested number of cells; the mesh holds about this many. */
  cells: number;
  seaLevel: number;
  roughness: number;
}

export interface World {
  seed: string;
  settings: WorldSettings;
  width: number;
  height: number;
  seaLevel: number;
  mesh: MeshCell[];
  layers: Record<Layer, LayerCell[]>;
  features: Map<string, Feature>;
}

/** Map extent in world units. Fixed for now; templates may change it later. */
export const MAP_WIDTH = 1600;
export const MAP_HEIGHT = 1000;

export function isLayer(value: string): value is Layer {
  return (LAYERS as readonly string[]).includes(value);
}

export function emptyLayerCell(): LayerCell {
  return { exists: true, height: 0, moisture: 0, tags: new Set(), owner: {} };
}
