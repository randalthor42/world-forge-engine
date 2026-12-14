/**
 * A uniform grid over cell centres for fast nearest-cell lookups.
 * Because cells are Voronoi regions, the nearest centre is the cell that
 * contains the point, so this is also how the viewer picks a cell.
 */
export class SpatialGrid {
  private readonly cols: number;
  private readonly rows: number;
  private readonly size: number;
  private readonly starts: Uint32Array;
  private readonly items: Uint32Array;

  constructor(
    private readonly xs: ArrayLike<number>,
    private readonly ys: ArrayLike<number>,
    readonly width: number,
    readonly height: number,
  ) {
    const count = xs.length;
    this.size = Math.max(1e-9, Math.sqrt((width * height) / Math.max(1, count)));
    this.cols = Math.max(1, Math.ceil(width / this.size));
    this.rows = Math.max(1, Math.ceil(height / this.size));
    const buckets = this.cols * this.rows;
    const counts = new Uint32Array(buckets + 1);
    const bucketOf = new Uint32Array(count);
    for (let i = 0; i < count; i++) {
      const b = this.bucket(xs[i]!, ys[i]!);
      bucketOf[i] = b;
      counts[b + 1]!++;
    }
    for (let b = 0; b < buckets; b++) counts[b + 1]! += counts[b]!;
    this.starts = counts;
    this.items = new Uint32Array(count);
    const fill = counts.slice(0, buckets);
    for (let i = 0; i < count; i++) this.items[fill[bucketOf[i]!]!++] = i;
  }

  private bucket(x: number, y: number): number {
    const c = Math.min(this.cols - 1, Math.max(0, Math.floor(x / this.size)));
    const r = Math.min(this.rows - 1, Math.max(0, Math.floor(y / this.size)));
    return r * this.cols + c;
  }

  /** Index of the closest point, or -1 if there are none. */
  nearest(x: number, y: number): number {
    if (this.items.length === 0) return -1;
    const c0 = Math.min(this.cols - 1, Math.max(0, Math.floor(x / this.size)));
    const r0 = Math.min(this.rows - 1, Math.max(0, Math.floor(y / this.size)));
    let best = -1;
    let bestD = Infinity;
    const maxRing = Math.max(this.cols, this.rows);
    for (let ring = 0; ring <= maxRing; ring++) {
      for (let r = r0 - ring; r <= r0 + ring; r++) {
        if (r < 0 || r >= this.rows) continue;
        for (let c = c0 - ring; c <= c0 + ring; c++) {
          if (c < 0 || c >= this.cols) continue;
          if (Math.max(Math.abs(r - r0), Math.abs(c - c0)) !== ring) continue;
          const b = r * this.cols + c;
          for (let k = this.starts[b]!; k < this.starts[b + 1]!; k++) {
            const i = this.items[k]!;
            const dx = this.xs[i]! - x;
            const dy = this.ys[i]! - y;
            const d = dx * dx + dy * dy;
            if (d < bestD || (d === bestD && i < best)) {
              bestD = d;
              best = i;
            }
          }
        }
      }
      /** Anything in a ring further out is at least `ring * size` away. */
      if (best !== -1 && Math.sqrt(bestD) <= ring * this.size) break;
    }
    return best;
  }

  /** Indices of all points within `radius` of (x, y), in ascending order. */
  within(x: number, y: number, radius: number): number[] {
    const out: number[] = [];
    const r2 = radius * radius;
    const cMin = Math.max(0, Math.floor((x - radius) / this.size));
    const cMax = Math.min(this.cols - 1, Math.floor((x + radius) / this.size));
    const rMin = Math.max(0, Math.floor((y - radius) / this.size));
    const rMax = Math.min(this.rows - 1, Math.floor((y + radius) / this.size));
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        const b = r * this.cols + c;
        for (let k = this.starts[b]!; k < this.starts[b + 1]!; k++) {
          const i = this.items[k]!;
          const dx = this.xs[i]! - x;
          const dy = this.ys[i]! - y;
          if (dx * dx + dy * dy <= r2) out.push(i);
        }
      }
    }
    return out.sort((a, b) => a - b);
  }
}
