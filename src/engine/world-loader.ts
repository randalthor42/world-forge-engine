import { VoronoiMeshBuilder, type CellPolygons, type MeshBuilder } from "./mesh";
import { SaveFileError, WorldSerializer, type WorldCodec } from "../world/save";
import type { World } from "../world/types";

export interface LoadedWorld {
  world: World;
  polygons: CellPolygons;
}

/** Opens a world from saved text, ready to draw. */
export interface WorldReader {
  load(text: string): LoadedWorld;
}

/**
 * Opens a saved world: the serializer parses and checks the file, then the
 * mesh builder rebuilds the cell outlines from the saved positions. The rebuilt
 * neighbours must match the saved ones, which catches files whose positions and
 * neighbours were edited apart.
 */
export class WorldLoader implements WorldReader {
  constructor(
    private readonly serializer: WorldCodec = new WorldSerializer(),
    private readonly meshBuilder: MeshBuilder = new VoronoiMeshBuilder(),
  ) {}

  load(text: string): LoadedWorld {
    const world = this.serializer.fromText(text);
    const { cells, polygons } = this.meshBuilder.build(
      world.mesh.map((c) => c.x),
      world.mesh.map((c) => c.y),
      world.width,
      world.height,
    );
    for (const cell of cells) {
      const saved = world.mesh[cell.id]!;
      if (!WorldLoader.sameMembers(saved.neighbours, cell.neighbours) || saved.isEdge !== cell.isEdge) {
        throw new SaveFileError([
          `cell ${cell.id}'s neighbours do not match its position; the file may have been edited by hand`,
        ]);
      }
    }
    return { world, polygons };
  }

  private static sameMembers(a: readonly number[], b: readonly number[]): boolean {
    if (a.length !== b.length) return false;
    const set = new Set(a);
    return b.every((x) => set.has(x));
  }
}
