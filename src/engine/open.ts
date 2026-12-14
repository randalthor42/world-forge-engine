import { buildMesh, type CellPolygons } from "./mesh";
import { SaveFileError, worldFromText } from "../world/save";
import type { World } from "../world/types";

export interface OpenedWorld {
  world: World;
  polygons: CellPolygons;
}

/**
 * Open a saved world: parse and check the file, then rebuild the cell outlines
 * from the saved positions. The rebuilt neighbours must match the saved ones,
 * which catches files whose positions and neighbours were edited apart.
 */
export function openWorld(text: string): OpenedWorld {
  const world = worldFromText(text);
  const { cells, polygons } = buildMesh(
    world.mesh.map((c) => c.x),
    world.mesh.map((c) => c.y),
    world.width,
    world.height,
  );
  for (const cell of cells) {
    const saved = world.mesh[cell.id]!;
    if (!sameMembers(saved.neighbours, cell.neighbours) || saved.isEdge !== cell.isEdge) {
      throw new SaveFileError([
        `cell ${cell.id}'s neighbours do not match its position; the file may have been edited by hand`,
      ]);
    }
  }
  return { world, polygons };
}

function sameMembers(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((x) => set.has(x));
}
