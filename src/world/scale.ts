import type { World } from "./types";

/**
 * Kilometres across one cell. The travel speeds in the design are counted in
 * cells a day (5 on foot, 8 on horse, 15 by ship), so 5 km a cell gives about
 * 25 km a day on foot, 40 on horse and 75 by ship. Because a cell is a fixed
 * size, more cells means a larger world, not a finer one.
 */
export const KM_PER_CELL = 5;

/**
 * Turns map units into real distances. Everything that needs a size on the
 * ground (scale bar, travel, the size of a city or a lake) should go through
 * this, so all of it stays at the same scale.
 */
export class WorldScale {
  constructor(readonly kmPerCell = KM_PER_CELL) {}

  /** Map units between neighbouring cell centres, on average. */
  cellSpacing(world: Pick<World, "width" | "height" | "mesh">): number {
    return Math.sqrt((world.width * world.height) / Math.max(1, world.mesh.length));
  }

  kmPerUnit(world: Pick<World, "width" | "height" | "mesh">): number {
    return this.kmPerCell / this.cellSpacing(world);
  }

  /** Width and height of the whole map in kilometres. */
  sizeKm(world: Pick<World, "width" | "height" | "mesh">): { width: number; height: number } {
    const k = this.kmPerUnit(world);
    return { width: world.width * k, height: world.height * k };
  }
}
