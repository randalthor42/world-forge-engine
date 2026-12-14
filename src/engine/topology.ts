import type { MeshCell } from "../world/types";

/** Questions about how cells connect, answered by walking the mesh. */
export class MeshTopology {
  constructor(private readonly mesh: readonly MeshCell[]) {}

  /** Breadth-first distance in cell steps from the nearest cell where `isSource` holds; -1 if unreachable. */
  distanceFrom(isSource: (id: number) => boolean): Int32Array {
    const mesh = this.mesh;
    const dist = new Int32Array(mesh.length).fill(-1);
    const queue = new Int32Array(mesh.length);
    let head = 0;
    let tail = 0;
    for (const cell of mesh) {
      if (isSource(cell.id)) {
        dist[cell.id] = 0;
        queue[tail++] = cell.id;
      }
    }
    while (head < tail) {
      const id = queue[head++]!;
      for (const nb of mesh[id]!.neighbours) {
        if (dist[nb] === -1) {
          dist[nb] = dist[id]! + 1;
          queue[tail++] = nb;
        }
      }
    }
    return dist;
  }
}
