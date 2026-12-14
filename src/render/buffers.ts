import type { CellPolygons } from "../engine/mesh";

/**
 * Everything the GPU needs to draw the cells, as flat typed arrays.
 * Built without Three.js so it can run in the worker and be transferred to the page.
 */
export interface CellBuffers {
  /** x, y, z per vertex: each cell's centre followed by its outline. y is negated (scene y points up). */
  positions: Float32Array;
  /** Three vertex indices per triangle; each cell is a fan around its centre. */
  indices: Uint32Array;
  /** Border segments as x, y, z pairs. An edge shared by two cells appears once. */
  borders: Float32Array;
  /** First vertex of each cell; cell `i` owns vertices `vertexOffsets[i]` to `vertexOffsets[i + 1]`. */
  vertexOffsets: Uint32Array;
}

const BORDER_Z = 1;

export function buildCellBuffers(
  centres: ReadonlyArray<{ x: number; y: number }>,
  polygons: CellPolygons,
): CellBuffers {
  const n = centres.length;
  const { offsets, vertices } = polygons;
  const outlineCount = offsets[n]!;
  const positions = new Float32Array((n + outlineCount) * 3);
  const indices = new Uint32Array(outlineCount * 3);
  const vertexOffsets = new Uint32Array(n + 1);
  const borders: number[] = [];
  const seen = new Set<string>();

  let v = 0;
  let t = 0;
  for (let i = 0; i < n; i++) {
    vertexOffsets[i] = v;
    const centre = v;
    positions[v * 3] = centres[i]!.x;
    positions[v * 3 + 1] = -centres[i]!.y;
    v++;
    const start = offsets[i]!;
    const count = offsets[i + 1]! - start;
    for (let k = 0; k < count; k++) {
      const next = (k + 1) % count;
      const ax = vertices[2 * (start + k)]!;
      const ay = vertices[2 * (start + k) + 1]!;
      const bx = vertices[2 * (start + next)]!;
      const by = vertices[2 * (start + next) + 1]!;
      positions[v * 3] = ax;
      positions[v * 3 + 1] = -ay;
      indices[t++] = centre;
      indices[t++] = centre + 1 + k;
      indices[t++] = centre + 1 + next;
      v++;
      /** Neighbouring cells share outline points exactly, so an edge can be keyed by its two ends in either order. */
      const key = ax < bx || (ax === bx && ay < by) ? `${ax},${ay},${bx},${by}` : `${bx},${by},${ax},${ay}`;
      if (seen.has(key)) continue;
      seen.add(key);
      borders.push(ax, -ay, BORDER_Z, bx, -by, BORDER_Z);
    }
  }
  vertexOffsets[n] = v;
  return { positions, indices, borders: new Float32Array(borders), vertexOffsets };
}
