import { describe, expect, it } from "vitest";
import { smallWorld } from "./helpers";
import { SpatialGrid } from "../src/engine/spatial";

describe("mesh", () => {
  const { world, polygons } = smallWorld("mesh-check", { cells: 3_000 });
  const n = world.mesh.length;

  it("has about the requested number of cells, with ids equal to their index", () => {
    expect(Math.abs(n - 3_000)).toBeLessThan(3_000 * 0.02);
    world.mesh.forEach((cell, i) => expect(cell.id).toBe(i));
  });

  it("is symmetric: if A borders B then B borders A", () => {
    for (const cell of world.mesh) {
      for (const nb of cell.neighbours) {
        expect(world.mesh[nb]!.neighbours, `cell ${nb} should list ${cell.id}`).toContain(cell.id);
      }
    }
  });

  it("has no self, duplicate or out-of-range neighbours, and every cell has some", () => {
    for (const cell of world.mesh) {
      expect(cell.neighbours.length).toBeGreaterThanOrEqual(2);
      expect(new Set(cell.neighbours).size).toBe(cell.neighbours.length);
      expect(cell.neighbours).not.toContain(cell.id);
      for (const nb of cell.neighbours) expect(nb).toBeLessThan(n);
    }
  });

  it("flags edge cells, and only near the map border", () => {
    const spacing = Math.sqrt((world.width * world.height) / n);
    const edges = world.mesh.filter((c) => c.isEdge);
    expect(edges.length).toBeGreaterThan(0);
    for (const c of edges) {
      const toBorder = Math.min(c.x, world.width - c.x, c.y, world.height - c.y);
      expect(toBorder).toBeLessThan(2 * spacing);
    }
  });

  it("gives every cell a closed outline inside the map that contains its centre", () => {
    for (const cell of world.mesh) {
      const start = polygons.offsets[cell.id]!;
      const end = polygons.offsets[cell.id + 1]!;
      expect(end - start).toBeGreaterThanOrEqual(3);
      const ring: Array<[number, number]> = [];
      for (let k = start; k < end; k++) {
        const x = polygons.vertices[2 * k]!;
        const y = polygons.vertices[2 * k + 1]!;
        expect(x).toBeGreaterThanOrEqual(-1e-3);
        expect(y).toBeGreaterThanOrEqual(-1e-3);
        expect(x).toBeLessThanOrEqual(world.width + 1e-3);
        expect(y).toBeLessThanOrEqual(world.height + 1e-3);
        ring.push([x, y]);
      }
      expect(pointInPolygon(cell.x, cell.y, ring)).toBe(true);
    }
  });

  it("finds the containing cell from a point (used for hover and click)", () => {
    const grid = new SpatialGrid(
      world.mesh.map((c) => c.x),
      world.mesh.map((c) => c.y),
      world.width,
      world.height,
    );
    for (const cell of world.mesh.filter((_, i) => i % 37 === 0)) {
      expect(grid.nearest(cell.x + 0.01, cell.y - 0.01)).toBe(cell.id);
    }
    /** Check against brute force at random-ish spots. */
    for (let i = 0; i < 200; i++) {
      const x = (i * 97.3) % world.width;
      const y = (i * 53.9) % world.height;
      let best = -1;
      let bestD = Infinity;
      for (const c of world.mesh) {
        const d = (c.x - x) ** 2 + (c.y - y) ** 2;
        if (d < bestD) [best, bestD] = [c.id, d];
      }
      expect(grid.nearest(x, y)).toBe(best);
    }
  });
});

function pointInPolygon(x: number, y: number, ring: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
