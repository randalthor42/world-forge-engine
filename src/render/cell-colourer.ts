import type { Layer, World } from "../world/types";
import { NO_CORNER, type CellBuffers } from "./buffers";
import { FractalNoise, SimplexNoise } from "../engine/noise";
import { RandomStreams } from "../engine/random";
import { hexToRgb } from "./colour";
import type { ColourVariation, MapStyle } from "./map-style";

const NORTH_WEST = { x: -Math.SQRT1_2, y: -Math.SQRT1_2 };

/**
 * Works out the colour of every vertex for a style: each cell's own colour,
 * then optional hill shading, then optional blending across shared corners.
 * No Three.js here, so it can be tested without a browser.
 */
export class CellColourer {
  /** Returns r, g, b per vertex of `buffers`, in [0, 1]. */
  colour(world: World, layer: Layer, style: MapStyle, buffers: CellBuffers): Float32Array {
    const cells = world.layers[layer];
    const n = cells.length;
    const ctx = { seaLevel: world.seaLevel };
    const own = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) own.set(style.cellColour(cells[i]!, ctx), i * 3);

    const variation = style.look?.variation;
    if (variation && variation.amount > 0) this.swirl(world, own, variation);

    const shade = style.look?.hillShade ?? 0;
    if (shade > 0) {
      const factors = this.hillShade(world, layer, shade);
      for (let i = 0; i < n; i++)
        for (let c = 0; c < 3; c++) own[i * 3 + c] = Math.min(1, own[i * 3 + c]! * factors[i]!);
    }

    const out = new Float32Array(buffers.vertexOffsets[n]! * 3);
    const corner = style.look?.smooth ? this.cornerAverages(world, layer, own, buffers) : null;
    for (let i = 0; i < n; i++) {
      const water = cells[i]!.height < world.seaLevel ? 1 : 0;
      for (let v = buffers.vertexOffsets[i]!; v < buffers.vertexOffsets[i + 1]!; v++) {
        const id = buffers.corners[v]!;
        const src = corner && id !== NO_CORNER ? corner : own;
        const at = corner && id !== NO_CORNER ? (id * 2 + water) * 3 : i * 3;
        out[v * 3] = src[at]!;
        out[v * 3 + 1] = src[at + 1]!;
        out[v * 3 + 2] = src[at + 2]!;
      }
    }
    return out;
  }

  /**
   * A brightness factor per cell from the slope of the land, lit from the north-west.
   * The slope comes from a least-squares fit over each cell's neighbours. Water is not shaded.
   */
  hillShade(world: World, layer: Layer, strength: number): Float32Array {
    const cells = world.layers[layer];
    const factors = new Float32Array(cells.length).fill(1);
    const spacing = Math.sqrt((world.width * world.height) / world.mesh.length);
    for (const m of world.mesh) {
      const h = cells[m.id]!.height;
      if (h < world.seaLevel) continue;
      let sxx = 0,
        sxy = 0,
        syy = 0,
        sxh = 0,
        syh = 0;
      for (const nb of m.neighbours) {
        const o = world.mesh[nb]!;
        const dx = (o.x - m.x) / spacing;
        const dy = (o.y - m.y) / spacing;
        /** Water counts as sea level, so coasts do not look like cliffs. */
        const dh = Math.max(world.seaLevel, cells[nb]!.height) - h;
        sxx += dx * dx;
        sxy += dx * dy;
        syy += dy * dy;
        sxh += dx * dh;
        syh += dy * dh;
      }
      const det = sxx * syy - sxy * sxy;
      if (Math.abs(det) < 1e-9) continue;
      const gx = (syy * sxh - sxy * syh) / det;
      const gy = (sxx * syh - sxy * sxh) / det;
      /** Positive when the ground faces the light. */
      const lit = -(gx * NORTH_WEST.x + gy * NORTH_WEST.y) * 40;
      factors[m.id] = 1 + strength * Math.max(-1, Math.min(1, lit)) * 0.4;
    }
    return factors;
  }

  /**
   * Shift colours toward two tints following large seeded swirls of noise, so
   * the same seed always gets the same swirls.
   */
  private swirl(world: World, own: Float32Array, variation: ColourVariation): void {
    const noise = new FractalNoise(
      new SimplexNoise(new RandomStreams(world.seed).stream("style", "swirl")),
      3,
      0.5,
      variation.swirls / world.width,
    );
    const tints = variation.tints.map(hexToRgb);
    for (const cell of world.mesh) {
      const t = noise.sample(cell.x, cell.y);
      const tint = tints[t > 0 ? 0 : 1]!;
      const amount = Math.min(1, Math.abs(t) * 1.6) * variation.amount;
      for (let c = 0; c < 3; c++) {
        const i = cell.id * 3 + c;
        own[i] = own[i]! + (tint[c]! - own[i]!) * amount;
      }
    }
  }

  /** Average colour at each corner, kept apart for land (slot 0) and water (slot 1) so coasts stay crisp. */
  private cornerAverages(world: World, layer: Layer, own: Float32Array, buffers: CellBuffers): Float32Array {
    const cells = world.layers[layer];
    const sums = new Float32Array(buffers.cornerCount * 2 * 3);
    const counts = new Uint16Array(buffers.cornerCount * 2);
    for (let i = 0; i < cells.length; i++) {
      const water = cells[i]!.height < world.seaLevel ? 1 : 0;
      for (let v = buffers.vertexOffsets[i]! + 1; v < buffers.vertexOffsets[i + 1]!; v++) {
        const slot = buffers.corners[v]! * 2 + water;
        counts[slot]!++;
        sums[slot * 3] = sums[slot * 3]! + own[i * 3]!;
        sums[slot * 3 + 1] = sums[slot * 3 + 1]! + own[i * 3 + 1]!;
        sums[slot * 3 + 2] = sums[slot * 3 + 2]! + own[i * 3 + 2]!;
      }
    }
    for (let slot = 0; slot < counts.length; slot++) {
      const c = counts[slot]!;
      if (c > 1) for (let k = 0; k < 3; k++) sums[slot * 3 + k] = sums[slot * 3 + k]! / c;
    }
    return sums;
  }
}
