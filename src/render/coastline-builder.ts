import type { CellPolygons } from "../engine/mesh";
import { RandomStreams } from "../engine/random";
import { MeshTopology } from "../engine/topology";
import type { World } from "../world/types";
import { WorldScale } from "../world/scale";
import { BoundaryTracer, type TracedLine } from "./boundary-tracer";
import { LandLevels } from "./land-levels";

/** One height level: the outline of all ground at or above it. */
export interface LevelOutline {
  /** Position of the level from the coast (0) to the highest level (1), for picking its colour. */
  at: number;
  lines: TracedLine[];
}

/** Lines and marks for the map art, traced from the surface layer. */
export interface Coastlines {
  coast: TracedLine[];
  /** Outlines of the water within a few cells of land, widest first (see `shelfDistances`). */
  shelves: TracedLine[][];
  /** Land height levels above the coast, lowest first. */
  levels: LevelOutline[];
  /** Wave marks on the open sea as x, y pairs in map units. */
  waves: number[];
}

export interface CoastlineOptions {
  /** How many cells out to sea each shelf reaches. */
  shelfDistances: readonly number[];
  /** How the land is split into height levels. */
  landLevels: LandLevels;
  /** Chance that an open-sea cell gets a wave mark. */
  waveChance: number;
  /** Wave marks stay at least this many cells away from land. */
  waveDistance: number;
}

const DEFAULTS: CoastlineOptions = {
  shelfDistances: [6, 3, 1],
  landLevels: LandLevels.standard(),
  waveChance: 0.07,
  waveDistance: 7,
};

/** Makes the lines and marks of the map art for a world. Rivers or lakes could add their own later. */
export interface MapArtBuilder {
  build(world: World, polygons: CellPolygons): Coastlines;
}

/**
 * Traces everything the painted map styles draw: the coastline, the shelves of
 * lighter water around it, the outlines of each land height level and the
 * wave marks. Pure work with no drawing, so the worker does it and sends the
 * result with the draw buffers. Wave marks come from the seed, so they never move.
 */
export class CoastlineBuilder implements MapArtBuilder {
  private readonly options: CoastlineOptions;

  constructor(options: Partial<CoastlineOptions> = {}) {
    this.options = { ...DEFAULTS, ...options };
  }

  build(world: World, polygons: CellPolygons): Coastlines {
    const surface = world.layers.surface;
    const tracer = new BoundaryTracer(world.mesh, polygons);
    const smooth = (lines: TracedLine[], passes: number) => lines.map((l) => BoundaryTracer.smooth(l, passes));
    const isLand = (id: number) => surface[id]!.height >= world.seaLevel;
    const topology = new MeshTopology(world.mesh);
    const toLand = topology.distanceFrom(isLand);
    /** Cells next to an edge cell can still touch the map border at a corner, so shelves keep two cells away. */
    const toEdge = topology.distanceFrom((id) => world.mesh[id]!.isEdge);

    const coast = smooth(tracer.trace(isLand), 2);
    const shelves = this.options.shelfDistances.map((d) =>
      smooth(
        /** Shelves stay off the map border, so every outline closes instead of running into it. */
        tracer.trace((id) => toLand[id]! >= 0 && toLand[id]! <= d && toEdge[id]! >= 2),
        3,
      ),
    );
    const levels: LevelOutline[] = [];
    const landLevels = this.options.landLevels;
    for (let i = 1; i < landLevels.count; i++) {
      const height = landLevels.height(i, world.seaLevel);
      const lines = smooth(
        tracer.trace((id) => surface[id]!.height >= height),
        2,
      );
      if (lines.length > 0) levels.push({ at: landLevels.position(i), lines });
    }
    return { coast, shelves, levels, waves: this.waves(world, toLand) };
  }

  private waves(world: World, toLand: Int32Array): number[] {
    const rng = new RandomStreams(world.seed).stream("art", "waves");
    const jitter = new WorldScale().cellSpacing(world) * 0.35;
    const out: number[] = [];
    for (const cell of world.mesh) {
      const roll = rng();
      const dx = (rng() * 2 - 1) * jitter;
      const dy = (rng() * 2 - 1) * jitter;
      const far = toLand[cell.id]! < 0 || toLand[cell.id]! >= this.options.waveDistance;
      if (far && !cell.isEdge && roll < this.options.waveChance) out.push(cell.x + dx, cell.y + dy);
    }
    return out;
  }
}
