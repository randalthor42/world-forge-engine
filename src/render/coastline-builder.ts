import type { CellPolygons } from "../engine/mesh";
import { MeshTopology } from "../engine/topology";
import type { World } from "../world/types";
import { BoundaryTracer, type TracedLine } from "./boundary-tracer";

/** Smoothed lines for drawing the coast and the depth rings around it. */
export interface Coastlines {
  coast: TracedLine[];
  /** One list of lines per ring, nearest the coast first. */
  rings: TracedLine[][];
}

/**
 * Traces the coastline and depth rings of the surface layer. Pure work with no
 * drawing, so the worker can do it and send the result with the draw buffers.
 */
export class CoastlineBuilder {
  /** @param ringDistances How many cells out to sea each depth ring sits. */
  constructor(private readonly ringDistances: readonly number[] = [1, 3, 6]) {}

  build(world: World, polygons: CellPolygons): Coastlines {
    const surface = world.layers.surface;
    const isLand = (id: number) => surface[id]!.height >= world.seaLevel;
    const tracer = new BoundaryTracer(world.mesh, polygons);
    const coast = tracer.trace(isLand).map((l) => BoundaryTracer.smooth(l, 2));
    const toLand = new MeshTopology(world.mesh).distanceFrom(isLand);
    const rings = this.ringDistances.map((d) =>
      tracer.trace((id) => toLand[id]! >= 0 && toLand[id]! <= d).map((l) => BoundaryTracer.smooth(l, 3)),
    );
    return { coast, rings };
  }
}
