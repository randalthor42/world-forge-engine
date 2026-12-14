import { describe, expect, it } from "vitest";
import { buildCellBuffers } from "../src/render/buffers";
import { smallWorld } from "./helpers";

describe("draw buffers", () => {
  const { world, polygons } = smallWorld("buffers", { cells: 2_000 });
  const buffers = buildCellBuffers(world.mesh, polygons);
  const n = world.mesh.length;
  const outline = polygons.offsets[n]!;

  it("hold a centre plus the outline for every cell", () => {
    expect(buffers.positions.length).toBe((n + outline) * 3);
    expect(buffers.vertexOffsets).toHaveLength(n + 1);
    expect(buffers.vertexOffsets[n]).toBe(n + outline);
    for (let i = 0; i < n; i++) {
      const v = buffers.vertexOffsets[i]!;
      expect(buffers.vertexOffsets[i + 1]! - v).toBe(1 + polygons.offsets[i + 1]! - polygons.offsets[i]!);
      expect(buffers.positions[v * 3]).toBeCloseTo(world.mesh[i]!.x, 3);
      expect(buffers.positions[v * 3 + 1]).toBeCloseTo(-world.mesh[i]!.y, 3);
    }
  });

  it("only index vertices that exist", () => {
    expect(buffers.indices.length).toBe(outline * 3);
    for (const index of buffers.indices) expect(index).toBeLessThan(n + outline);
  });

  it("draw each shared border once", () => {
    const segments = buffers.borders.length / 6;
    const keys = new Set<string>();
    for (let s = 0; s < segments; s++) {
      const [ax, ay, , bx, by] = buffers.borders.subarray(s * 6, s * 6 + 6);
      const key = ax! < bx! || (ax === bx && ay! < by!) ? `${ax},${ay},${bx},${by}` : `${bx},${by},${ax},${ay}`;
      expect(keys.has(key)).toBe(false);
      keys.add(key);
    }
    /** Every inner edge is shared by two cells, so about half the outline edges remain. */
    expect(segments).toBeLessThan(outline * 0.6);
    expect(segments).toBeGreaterThan(outline * 0.45);
  });
});
