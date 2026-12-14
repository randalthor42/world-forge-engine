import { RandomStreams } from "../engine/random";
import { WorldScale } from "../world/scale";
import { toMapSpace, toPath } from "./canvas-paths";
import { CoastlineBuilder, type Coastlines, type MapArtBuilder } from "./coastline-builder";
import { DEFAULT_INK, type InkColours, type StyleLook } from "./map-style";
import type { OverlayFrame, OverlayLayer, WorldDrawData } from "./overlay";

/**
 * An inked, smoothed coastline with a soft halo and ripple lines along the
 * shelves of shallow water, like the hatched coasts of old maps. Lines are traced once per world and
 * smoothed for drawing only; the cells are never changed.
 */
export class CoastlineLayer implements OverlayLayer {
  private ink: InkColours = DEFAULT_INK;
  readonly id = "coastline";
  visible = false;
  private lines: Coastlines | null = null;
  private paths: { coast: Path2D; rings: Path2D[] } | null = null;

  constructor(private readonly builder: MapArtBuilder = new CoastlineBuilder()) {}

  prepare({ world, polygons, coastlines }: WorldDrawData): void {
    this.lines = coastlines ?? this.builder.build(world, polygons);
    this.paths = null;
  }

  applyLook(look: StyleLook): void {
    this.ink = look.ink ?? DEFAULT_INK;
  }

  draw(ctx: CanvasRenderingContext2D, { camera }: OverlayFrame): void {
    if (!this.lines) return;
    this.paths ??= { coast: toPath(this.lines.coast), rings: this.lines.shelves.map(toPath) };
    const px = 1 / camera.pixelsPerUnit;
    toMapSpace(ctx, camera);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = this.ink.ring;
    const rings = this.paths.rings;
    rings.forEach((ring, i) => {
      /** Shelves come widest first, so the line nearest the coast is drawn last and strongest. */
      ctx.globalAlpha = 0.12 + (0.3 * (i + 1)) / rings.length;
      ctx.lineWidth = 0.9 * px;
      ctx.stroke(ring);
    });
    ctx.globalAlpha = 1;
    ctx.strokeStyle = this.ink.halo;
    ctx.lineWidth = 7 * px;
    ctx.stroke(this.paths.coast);
    ctx.strokeStyle = this.ink.line;
    ctx.lineWidth = 1.7 * px;
    ctx.stroke(this.paths.coast);
  }
}

/** A double ruled border round the map with alternating light and dark marks, as on printed maps. */
export class FrameLayer implements OverlayLayer {
  private ink: InkColours = DEFAULT_INK;
  readonly id = "frame";
  visible = false;

  /** @param markEvery Map units between the alternating marks. */
  constructor(private readonly markEvery = 50) {}

  applyLook(look: StyleLook): void {
    this.ink = look.ink ?? DEFAULT_INK;
  }

  draw(ctx: CanvasRenderingContext2D, { world, camera }: OverlayFrame): void {
    const a = camera.toScreen(0, 0);
    const b = camera.toScreen(world.width, world.height);
    const band = 6;
    ctx.lineWidth = 1;
    ctx.strokeStyle = this.ink.line;
    ctx.fillStyle = this.ink.line;
    const marks = (from: number, to: number, units: number, place: (s: number, e: number) => void) => {
      const count = Math.ceil(units / this.markEvery);
      for (let i = 0; i < count; i += 2) {
        const s = from + ((to - from) * i) / count;
        const e = from + ((to - from) * Math.min(count, i + 1)) / count;
        place(s, e);
      }
    };
    marks(a.x, b.x, world.width, (s, e) => {
      ctx.fillRect(s, a.y - band, e - s, band);
      ctx.fillRect(s, b.y, e - s, band);
    });
    marks(a.y, b.y, world.height, (s, e) => {
      ctx.fillRect(a.x - band, s, band, e - s);
      ctx.fillRect(b.x, s, band, e - s);
    });
    ctx.strokeRect(a.x - band, a.y - band, b.x - a.x + 2 * band, b.y - a.y + 2 * band);
    ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.lineWidth = 2;
    ctx.strokeRect(a.x - band - 4, a.y - band - 4, b.x - a.x + 2 * band + 8, b.y - a.y + 2 * band + 8);
  }
}

/** An eight-pointed compass rose in the lower right of the view. */
export class CompassLayer implements OverlayLayer {
  private ink: InkColours = DEFAULT_INK;
  readonly id = "compass";
  visible = false;

  constructor(private readonly radius = 42) {}

  applyLook(look: StyleLook): void {
    this.ink = look.ink ?? DEFAULT_INK;
  }

  draw(ctx: CanvasRenderingContext2D, { camera }: OverlayFrame): void {
    const r = this.radius;
    const cx = camera.viewportWidth - r - 28;
    const cy = camera.viewportHeight - r - 64;
    ctx.translate(cx, cy);
    ctx.lineWidth = 1;
    ctx.strokeStyle = this.ink.line;
    ctx.fillStyle = this.ink.card;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.64, 0, Math.PI * 2);
    ctx.stroke();
    this.star(ctx, r * 0.62, r * 0.12, Math.PI / 4);
    this.star(ctx, r, r * 0.16, 0);
    ctx.fillStyle = this.ink.line;
    ctx.font = "600 13px Georgia, 'Times New Roman', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText("N", 0, -r - 2);
  }

  /** Four points, each split into a dark and a light half. */
  private star(ctx: CanvasRenderingContext2D, length: number, width: number, turn: number): void {
    for (let k = 0; k < 4; k++) {
      const angle = turn + (k * Math.PI) / 2 - Math.PI / 2;
      const tip = { x: Math.cos(angle) * length, y: Math.sin(angle) * length };
      const side = { x: Math.cos(angle + Math.PI / 2) * width, y: Math.sin(angle + Math.PI / 2) * width };
      for (const [sign, fill] of [
        [1, this.ink.line],
        [-1, this.ink.card],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(tip.x, tip.y);
        ctx.lineTo(side.x * sign, side.y * sign);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.stroke();
      }
    }
  }
}

/**
 * Paper grain and a darker rim over the map. Meant for a canvas blended with
 * "multiply", so it tints what is below it like ink soaking into paper. The
 * grain is made from a fixed seed, so every map and export looks the same.
 */
export class PaperLayer implements OverlayLayer {
  readonly id = "paper";
  visible = false;
  private pattern: CanvasPattern | null = null;

  draw(ctx: CanvasRenderingContext2D, { world, camera }: OverlayFrame): void {
    this.pattern ??= PaperLayer.grain(ctx);
    const a = camera.toScreen(0, 0);
    const b = camera.toScreen(world.width, world.height);
    if (this.pattern) {
      const s = Math.max(0.5, Math.min(2, camera.pixelsPerUnit));
      this.pattern.setTransform(new DOMMatrix().translate(a.x, a.y).scale(s, s));
      ctx.fillStyle = this.pattern;
      ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    }
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    const rim = ctx.createRadialGradient(
      cx,
      cy,
      Math.min(b.x - a.x, b.y - a.y) * 0.35,
      cx,
      cy,
      Math.hypot(b.x - a.x, b.y - a.y) * 0.55,
    );
    rim.addColorStop(0, "rgba(255, 255, 255, 0)");
    rim.addColorStop(1, "rgba(150, 112, 66, 0.45)");
    ctx.fillStyle = rim;
    ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
  }

  /** A tile of warm, blotchy paper: soft stains plus fine grain, all near white so "multiply" only darkens a little. */
  private static grain(ctx: CanvasRenderingContext2D): CanvasPattern | null {
    const size = 256;
    const tile = document.createElement("canvas");
    tile.width = size;
    tile.height = size;
    const t = tile.getContext("2d");
    if (!t) return null;
    const rng = new RandomStreams("paper").stream("grain");
    t.fillStyle = "rgb(250, 244, 230)";
    t.fillRect(0, 0, size, size);
    for (let i = 0; i < 40; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = 20 + rng() * 60;
      const stain = t.createRadialGradient(x, y, 0, x, y, r);
      stain.addColorStop(0, `rgba(196, 160, 110, ${0.03 + rng() * 0.05})`);
      stain.addColorStop(1, "rgba(196, 160, 110, 0)");
      t.fillStyle = stain;
      for (const dx of [-size, 0, size]) {
        for (const dy of [-size, 0, size]) {
          t.save();
          t.translate(dx, dy);
          t.fillRect(x - r, y - r, 2 * r, 2 * r);
          t.restore();
        }
      }
    }
    const image = t.getImageData(0, 0, size, size);
    for (let p = 0; p < image.data.length; p += 4) {
      const g = (rng() - 0.5) * 14;
      image.data[p] = Math.max(0, Math.min(255, image.data[p]! + g));
      image.data[p + 1] = Math.max(0, Math.min(255, image.data[p + 1]! + g));
      image.data[p + 2] = Math.max(0, Math.min(255, image.data[p + 2]! + g * 0.8));
    }
    t.putImageData(image, 0, 0);
    return ctx.createPattern(tile, "repeat");
  }
}

/**
 * Small double-crested wave marks scattered over the open sea. They are drawn
 * in map units, about one cell wide, so they keep their size against the land
 * when zooming, and they fade out when too small to read.
 */
export class WaveLayer implements OverlayLayer {
  private ink: InkColours = DEFAULT_INK;
  readonly id = "waves";
  visible = false;
  private path: Path2D | null = null;
  private waves: number[] = [];
  private size = 1;

  constructor(private readonly builder: MapArtBuilder = new CoastlineBuilder()) {}

  prepare({ world, polygons, coastlines }: WorldDrawData): void {
    this.waves = (coastlines ?? this.builder.build(world, polygons)).waves;
    this.size = new WorldScale().cellSpacing(world) * 0.55;
    this.path = null;
  }

  applyLook(look: StyleLook): void {
    this.ink = look.ink ?? DEFAULT_INK;
  }

  draw(ctx: CanvasRenderingContext2D, { camera }: OverlayFrame): void {
    const onScreen = this.size * camera.pixelsPerUnit;
    if (onScreen < 3) return;
    this.path ??= this.build();
    toMapSpace(ctx, camera);
    ctx.globalAlpha = Math.min(0.6, (onScreen - 3) / 6);
    ctx.strokeStyle = this.ink.ring;
    ctx.lineWidth = 1.1 / camera.pixelsPerUnit;
    ctx.lineCap = "round";
    ctx.stroke(this.path);
  }

  private build(): Path2D {
    const path = new Path2D();
    const s = this.size;
    for (let i = 0; i < this.waves.length; i += 2) {
      const x = this.waves[i]! - s;
      const y = this.waves[i + 1]!;
      path.moveTo(x, y);
      path.quadraticCurveTo(x + s * 0.5, y - s * 0.55, x + s, y);
      path.quadraticCurveTo(x + s * 1.5, y - s * 0.55, x + s * 2, y);
    }
    return path;
  }
}

/** A soft dark rim round the map, for a canvas blended with "multiply". */
export class VignetteLayer implements OverlayLayer {
  readonly id = "vignette";
  visible = false;

  constructor(private readonly rim = "rgba(30, 24, 60, 0.4)") {}

  draw(ctx: CanvasRenderingContext2D, { world, camera }: OverlayFrame): void {
    const a = camera.toScreen(0, 0);
    const b = camera.toScreen(world.width, world.height);
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    const gradient = ctx.createRadialGradient(
      cx,
      cy,
      Math.min(b.x - a.x, b.y - a.y) * 0.4,
      cx,
      cy,
      Math.hypot(b.x - a.x, b.y - a.y) * 0.56,
    );
    gradient.addColorStop(0, "rgba(255, 255, 255, 0)");
    gradient.addColorStop(1, this.rim);
    ctx.fillStyle = gradient;
    ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
  }
}
