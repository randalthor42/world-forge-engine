import { SpatialGrid } from "../engine/spatial";
import type { World } from "../world/types";

/** Finds the cell under a map point. Cells are Voronoi regions, so the nearest centre is the containing cell. */
export class CellPicker {
  private readonly grid: SpatialGrid;

  constructor(private readonly world: World) {
    this.grid = new SpatialGrid(
      world.mesh.map((c) => c.x),
      world.mesh.map((c) => c.y),
      world.width,
      world.height,
    );
  }

  /** The cell at map point (x, y), or null outside the map. */
  cellAt(x: number, y: number): number | null {
    if (x < 0 || y < 0 || x > this.world.width || y > this.world.height) return null;
    const id = this.grid.nearest(x, y);
    return id < 0 ? null : id;
  }
}
