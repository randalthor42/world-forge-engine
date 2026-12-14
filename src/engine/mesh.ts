import Delaunator from "delaunator";
import type { MeshCell } from "../world/types";

/** Cell outlines for drawing. Cell `i` uses vertices `offsets[i]` to `offsets[i + 1]` (x, y pairs). */
export interface CellPolygons {
  offsets: Uint32Array;
  vertices: Float32Array;
}

export interface MeshResult {
  cells: MeshCell[];
  polygons: CellPolygons;
}

/** Turns cell centres into the shared mesh: neighbours, edge flags and outlines. */
export interface MeshBuilder {
  build(xs: ArrayLike<number>, ys: ArrayLike<number>, width: number, height: number): MeshResult;
}

/** Average distance between cell centres for a map of this size. */
export function cellSpacing(width: number, height: number, count: number): number {
  return Math.sqrt((width * height) / Math.max(1, count));
}

/**
 * Builds the mesh as Voronoi cells around the centres, from a Delaunay triangulation (Delaunator).
 *
 * A ring of "ghost" points is placed just outside the map so every real cell
 * is closed. Ghosts never become cells: a real cell that touches one is marked
 * as an edge cell instead. Polygons are clipped to the map rectangle.
 *
 * The result depends only on the inputs, so a saved world can rebuild its
 * polygons from its cell positions.
 */
export class VoronoiMeshBuilder implements MeshBuilder {
  build(xs: ArrayLike<number>, ys: ArrayLike<number>, width: number, height: number): MeshResult {
    const n = xs.length;
    if (ys.length !== n) throw new Error("buildMesh: x and y arrays differ in length");
    if (n < 3) throw new Error("buildMesh: need at least 3 cells");

    const spacing = cellSpacing(width, height, n);
    const ghosts = this.ghostRing(width, height, spacing);
    const total = n + ghosts.length / 2;
    const coords = new Float64Array(total * 2);
    for (let i = 0; i < n; i++) {
      coords[2 * i] = xs[i]!;
      coords[2 * i + 1] = ys[i]!;
    }
    coords.set(ghosts, n * 2);

    const delaunay = new Delaunator(coords);
    const { triangles, halfedges } = delaunay;

    /** One incoming half-edge per point, preferring one on the hull so walks start cleanly. */
    const incoming = new Int32Array(total).fill(-1);
    for (let e = 0; e < triangles.length; e++) {
      const p = triangles[this.nextHalfedge(e)]!;
      if (incoming[p] === -1 || halfedges[e] === -1) incoming[p] = e;
    }

    const centres = this.circumcentres(coords, triangles);
    const cells: MeshCell[] = new Array(n);
    const offsets = new Uint32Array(n + 1);
    const verts: number[] = [];

    for (let p = 0; p < n; p++) {
      const start = incoming[p]!;
      if (start === -1) throw new Error(`buildMesh: cell ${p} is not part of the triangulation (duplicate point?)`);
      const neighbours: number[] = [];
      const ring: number[] = [];
      let isEdge = false;
      let e = start;
      do {
        const q = triangles[e]!;
        if (q < n) neighbours.push(q);
        else isEdge = true;
        const t = Math.floor(e / 3);
        ring.push(centres[2 * t]!, centres[2 * t + 1]!);
        const out = this.nextHalfedge(e);
        e = halfedges[out]!;
      } while (e !== -1 && e !== start);
      if (e === -1) throw new Error(`buildMesh: cell ${p} is open; the ghost ring did not enclose it`);

      cells[p] = { id: p, x: xs[p]!, y: ys[p]!, neighbours, isEdge };
      /** Cells near the border can poke out of the map even when no ghost is a neighbour. */
      const clipped = isEdge || this.outside(ring, width, height) ? this.clipToRect(ring, width, height) : ring;
      for (const v of clipped) verts.push(v);
      offsets[p + 1] = verts.length / 2;
    }

    return { cells, polygons: { offsets, vertices: new Float32Array(verts) } };
  }

  private nextHalfedge(e: number): number {
    return e % 3 === 2 ? e - 2 : e + 1;
  }

  private circumcentres(coords: Float64Array, triangles: Uint32Array): Float64Array {
    const out = new Float64Array((triangles.length / 3) * 2);
    for (let t = 0; t < triangles.length / 3; t++) {
      const a = triangles[3 * t]!;
      const b = triangles[3 * t + 1]!;
      const c = triangles[3 * t + 2]!;
      const ax = coords[2 * a]!,
        ay = coords[2 * a + 1]!;
      const bx = coords[2 * b]! - ax,
        by = coords[2 * b + 1]! - ay;
      const cx = coords[2 * c]! - ax,
        cy = coords[2 * c + 1]! - ay;
      const d = 2 * (bx * cy - by * cx);
      if (Math.abs(d) < 1e-12) {
        /** Degenerate triangle: fall back to its centroid. */
        out[2 * t] = ax + (bx + cx) / 3;
        out[2 * t + 1] = ay + (by + cy) / 3;
        continue;
      }
      const b2 = bx * bx + by * by;
      const c2 = cx * cx + cy * cy;
      out[2 * t] = ax + (cy * b2 - by * c2) / d;
      out[2 * t + 1] = ay + (bx * c2 - cx * b2) / d;
    }
    return out;
  }

  /** Points on a rectangle one spacing outside the map, with a small fixed stagger so they are not collinear. */
  private ghostRing(width: number, height: number, spacing: number): Float64Array {
    const pad = spacing;
    const out: number[] = [];
    const nx = Math.max(2, Math.ceil((width + 2 * pad) / spacing));
    const ny = Math.max(2, Math.ceil((height + 2 * pad) / spacing));
    const stagger = (k: number) => (k % 2 === 0 ? 0 : spacing * 0.25);
    for (let i = 0; i < nx; i++) {
      const x = -pad + ((width + 2 * pad) * i) / nx;
      out.push(x, -pad - stagger(i), x + spacing * 0.5, height + pad + stagger(i));
    }
    for (let j = 0; j < ny; j++) {
      const y = -pad + ((height + 2 * pad) * j) / ny;
      out.push(-pad - stagger(j), y + spacing * 0.5, width + pad + stagger(j), y);
    }
    return new Float64Array(out);
  }

  private outside(ring: number[], width: number, height: number): boolean {
    for (let k = 0; k < ring.length; k += 2) {
      const x = ring[k]!;
      const y = ring[k + 1]!;
      if (x < 0 || y < 0 || x > width || y > height) return true;
    }
    return false;
  }

  /** Sutherland–Hodgman clip of a convex polygon (flat x, y list) to [0, w] x [0, h]. */
  private clipToRect(poly: number[], w: number, h: number): number[] {
    let pts = poly;
    /** Each function is >= 0 on the inside of one rectangle edge. */
    const edges: Array<(x: number, y: number) => number> = [(x) => x, (x) => w - x, (_x, y) => y, (_x, y) => h - y];
    for (const inside of edges) {
      const out: number[] = [];
      const m = pts.length / 2;
      for (let i = 0; i < m; i++) {
        const ax = pts[2 * i]!,
          ay = pts[2 * i + 1]!;
        const j = (i + 1) % m;
        const bx = pts[2 * j]!,
          by = pts[2 * j + 1]!;
        const da = inside(ax, ay);
        const db = inside(bx, by);
        if (da >= 0) out.push(ax, ay);
        if (da >= 0 !== db >= 0) {
          const t = da / (da - db);
          out.push(ax + t * (bx - ax), ay + t * (by - ay));
        }
      }
      pts = out;
      if (pts.length === 0) break;
    }
    return pts;
  }
}
