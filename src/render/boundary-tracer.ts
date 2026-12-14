import type { CellPolygons } from "../engine/mesh";

/** A traced line in map coordinates as flat x, y pairs, and whether it closes on itself. */
export interface TracedLine {
  points: number[];
  closed: boolean;
}

/**
 * Finds the outline of a group of cells (for example all land, which gives the
 * coastline) by collecting the cell edges between an inside cell and an outside
 * neighbour and joining them into lines. Neighbouring cells share their corner
 * points exactly, so edges join by their end points.
 *
 * This is for drawing only: it reads cells and never changes them.
 */
export class BoundaryTracer {
  constructor(
    private readonly mesh: ReadonlyArray<{ neighbours: readonly number[] }>,
    private readonly polygons: CellPolygons,
  ) {}

  trace(inside: (id: number) => boolean): TracedLine[] {
    const segments = this.segments(inside);
    return this.join(segments);
  }

  /**
   * Smooth a traced line for drawing. A first pass keeps only the middle of each edge, which removes
   * the saw-tooth of cell steps; then corner cutting (Chaikin) rounds what is left. Each Chaikin pass
   * replaces every corner with two points a quarter of the way along its edges.
   */
  static smooth(line: TracedLine, passes = 2): TracedLine {
    let pts = BoundaryTracer.midpoints(line);
    for (let pass = 0; pass < passes; pass++) {
      const m = pts.length / 2;
      if (m < 3) break;
      const out: number[] = [];
      const last = line.closed ? m : m - 1;
      if (!line.closed) out.push(pts[0]!, pts[1]!);
      for (let i = 0; i < last; i++) {
        const j = (i + 1) % m;
        const ax = pts[2 * i]!;
        const ay = pts[2 * i + 1]!;
        const bx = pts[2 * j]!;
        const by = pts[2 * j + 1]!;
        out.push(0.75 * ax + 0.25 * bx, 0.75 * ay + 0.25 * by, 0.25 * ax + 0.75 * bx, 0.25 * ay + 0.75 * by);
      }
      if (!line.closed) out.push(pts[2 * (m - 1)]!, pts[2 * (m - 1) + 1]!);
      pts = out;
    }
    return { points: pts, closed: line.closed };
  }

  private static midpoints(line: TracedLine): number[] {
    const p = line.points;
    const m = p.length / 2;
    if (m < 3) return p;
    const out: number[] = line.closed ? [] : [p[0]!, p[1]!];
    const last = line.closed ? m : m - 1;
    for (let i = 0; i < last; i++) {
      const j = (i + 1) % m;
      out.push((p[2 * i]! + p[2 * j]!) / 2, (p[2 * i + 1]! + p[2 * j + 1]!) / 2);
    }
    if (!line.closed) out.push(p[2 * (m - 1)]!, p[2 * (m - 1) + 1]!);
    return out;
  }

  /** Every edge between an inside cell and an outside neighbour, as [ax, ay, bx, by]. */
  private segments(inside: (id: number) => boolean): number[][] {
    const out: number[][] = [];
    for (let a = 0; a < this.mesh.length; a++) {
      if (!inside(a)) continue;
      for (const b of this.mesh[a]!.neighbours) {
        if (inside(b)) continue;
        const shared = this.sharedCorners(a, b);
        if (shared.length === 4) out.push(shared);
      }
    }
    return out;
  }

  /** The two outline points cells a and b have in common, or fewer if they only touch at a clipped edge. */
  private sharedCorners(a: number, b: number): number[] {
    const { offsets, vertices } = this.polygons;
    const found: number[] = [];
    for (let i = offsets[a]!; i < offsets[a + 1]! && found.length < 4; i++) {
      const x = vertices[2 * i]!;
      const y = vertices[2 * i + 1]!;
      /** A corner where four cells meet can be listed twice in a row; count it once. */
      if (found.length === 2 && found[0] === x && found[1] === y) continue;
      for (let j = offsets[b]!; j < offsets[b + 1]!; j++) {
        if (vertices[2 * j] === x && vertices[2 * j + 1] === y) {
          found.push(x, y);
          break;
        }
      }
    }
    return found;
  }

  /** Join segments that share end points into lines. Open ends are walked first, then the closed loops. */
  private join(segments: number[][]): TracedLine[] {
    const key = (x: number, y: number) => `${x},${y}`;
    const ends = new Map<string, number[]>();
    segments.forEach((s, i) => {
      for (const k of [key(s[0]!, s[1]!), key(s[2]!, s[3]!)]) {
        const list = ends.get(k);
        if (list) list.push(i);
        else ends.set(k, [i]);
      }
    });
    const used = new Uint8Array(segments.length);
    const lines: TracedLine[] = [];

    const walk = (startSeg: number, fromX: number, fromY: number): TracedLine => {
      const points = [fromX, fromY];
      let seg = startSeg;
      let x = fromX;
      let y = fromY;
      for (;;) {
        used[seg] = 1;
        const s = segments[seg]!;
        const forward = s[0] === x && s[1] === y;
        x = forward ? s[2]! : s[0]!;
        y = forward ? s[3]! : s[1]!;
        if (x === fromX && y === fromY) return { points, closed: true };
        points.push(x, y);
        const next = (ends.get(key(x, y)) ?? []).find((i) => !used[i]);
        if (next === undefined) return { points, closed: false };
        seg = next;
      }
    };

    for (const [k, list] of ends) {
      if (list.length !== 1 || used[list[0]!]) continue;
      const [x, y] = k.split(",").map(Number) as [number, number];
      lines.push(walk(list[0]!, x, y));
    }
    segments.forEach((s, i) => {
      if (!used[i]) lines.push(walk(i, s[0]!, s[1]!));
    });
    return lines;
  }
}
