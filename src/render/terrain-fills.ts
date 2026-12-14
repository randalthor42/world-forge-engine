import { RandomStreams } from "../engine/random";
import { WorldScale } from "../world/scale";
import { toMapSpace, toPath } from "./canvas-paths";
import { CoastlineBuilder, type Coastlines, type MapArtBuilder } from "./coastline-builder";
import { ColourRamp } from "./colour";
import type { ColourVariation, StyleLook, TerrainFills } from "./map-style";
import type { OverlayFrame, OverlayLayer, WorldDrawData } from "./overlay";

interface Glow {
  x: number;
  y: number;
  radius: number;
  tint: string;
}

interface FillPaths {
  shelves: Path2D[];
  /** The coast first, then each land level from low to high. */
  levels: Array<{ at: number; path: Path2D }>;
}

/**
 * Paints the map as stepped height levels with smooth edges, like a hand-coloured
 * relief map: a flat sea, shelves of lighter water stacked toward the coast, and
 * land levels stacked from the coast up. Each level casts a small shadow to the
 * south-east (light from the north-west, as in the hill shading), which makes
 * the steps look raised. Everything is drawn in map units, so it stays sharp and
 * keeps its size against the cells at every zoom.
 *
 * Shown only for styles whose look has `fills`; the cells underneath are hidden
 * then, but still picked and highlighted.
 */
export class TerrainFillLayer implements OverlayLayer {
  readonly id = "fills";
  visible = false;
  private fills: TerrainFills | null = null;
  private ramp: ColourRamp | null = null;
  private variation: ColourVariation | undefined;
  private lines: Coastlines | null = null;
  private paths: FillPaths | null = null;
  private spacing = 1;
  private seed = "";

  constructor(private readonly builder: MapArtBuilder = new CoastlineBuilder()) {}

  prepare({ world, polygons, coastlines }: WorldDrawData): void {
    this.lines = coastlines ?? this.builder.build(world, polygons);
    this.paths = null;
    this.spacing = new WorldScale().cellSpacing(world);
    this.seed = world.seed;
  }

  applyLook(look: StyleLook): void {
    this.fills = look.fills ?? null;
    this.ramp = look.fills ? new ColourRamp(look.fills.land) : null;
    this.variation = look.variation;
    this.visible = this.fills !== null;
  }

  draw(ctx: CanvasRenderingContext2D, { world, camera }: OverlayFrame): void {
    if (!this.fills || !this.ramp || !this.lines) return;
    const lines = this.lines;
    this.paths ??= {
      shelves: lines.shelves.map(toPath),
      levels: [{ at: 0, path: toPath(lines.coast) }, ...lines.levels.map((l) => ({ at: l.at, path: toPath(l.lines) }))],
    };
    toMapSpace(ctx, camera);
    ctx.beginPath();
    ctx.rect(0, 0, world.width, world.height);
    ctx.clip();

    ctx.fillStyle = this.fills.sea;
    ctx.fillRect(0, 0, world.width, world.height);
    ctx.fillStyle = this.fills.shelf;
    for (const shelf of this.paths.shelves) ctx.fill(shelf, "evenodd");

    const shadow = this.spacing * 0.22;
    ctx.lineJoin = "round";
    ctx.lineWidth = 0.8 / camera.pixelsPerUnit;
    ctx.strokeStyle = this.fills.contour;
    for (const { at, path } of this.paths.levels) {
      ctx.save();
      ctx.translate(shadow, shadow);
      ctx.fillStyle = this.fills.shadow;
      ctx.fill(path, "evenodd");
      ctx.restore();
      const [r, g, b] = this.ramp.at(at).map((c) => Math.round(c * 255));
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fill(path, "evenodd");
      if (at > 0) ctx.stroke(path);
    }

    if (this.variation && this.variation.amount > 0) this.drawGlows(ctx, world.width, world.height, this.variation);
  }

  /** Large soft glows of the style's tints, placed from the seed so they never move. */
  private drawGlows(ctx: CanvasRenderingContext2D, width: number, height: number, variation: ColourVariation): void {
    const glows = this.glows(width, height, variation);
    ctx.globalCompositeOperation = "soft-light";
    for (const glow of glows) {
      const gradient = ctx.createRadialGradient(glow.x, glow.y, 0, glow.x, glow.y, glow.radius);
      gradient.addColorStop(0, glow.tint);
      gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.globalAlpha = variation.amount;
      ctx.fillStyle = gradient;
      ctx.fillRect(glow.x - glow.radius, glow.y - glow.radius, glow.radius * 2, glow.radius * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  private glows(width: number, height: number, variation: ColourVariation): Glow[] {
    const rng = new RandomStreams(this.seed).stream("art", "glows");
    const count = Math.max(1, Math.round(variation.swirls * variation.swirls * (height / width)));
    const radius = width / variation.swirls;
    return Array.from({ length: count }, (_, i) => ({
      x: rng() * width,
      y: rng() * height,
      radius: radius * (0.6 + rng() * 0.6),
      tint: variation.tints[i % 2]!,
    }));
  }
}
