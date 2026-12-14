import { WorldScale } from "../world/scale";
import { DEFAULT_INK, type InkColours, type StyleLook } from "./map-style";
import type { OverlayFrame, OverlayLayer } from "./overlay";

/** The longest round distance (1, 2 or 5 times a power of ten) that is at most `limit`. */
export function roundDistance(limit: number): number {
  if (!(limit > 0)) return 0;
  const power = 10 ** Math.floor(Math.log10(limit));
  for (const step of [5, 2, 1]) if (step * power <= limit) return step * power;
  return power;
}

/**
 * A scale bar in kilometres at the bottom middle of the view, redrawn at every
 * zoom so its length always matches the map. Distances come from WorldScale,
 * the same scale that travel and the size of places use.
 */
export class ScaleBarLayer implements OverlayLayer {
  private ink: InkColours = DEFAULT_INK;
  readonly id = "scale";
  visible = false;

  constructor(
    private readonly scale: WorldScale = new WorldScale(),
    private readonly maxWidth = 160,
  ) {}

  applyLook(look: StyleLook): void {
    this.ink = look.ink ?? DEFAULT_INK;
  }

  draw(ctx: CanvasRenderingContext2D, { world, camera }: OverlayFrame): void {
    const kmPerPixel = this.scale.kmPerUnit(world) / camera.pixelsPerUnit;
    const km = roundDistance(this.maxWidth * kmPerPixel);
    if (km <= 0) return;
    const width = km / kmPerPixel;
    const x = Math.round(camera.viewportWidth / 2 - width / 2);
    const y = camera.viewportHeight - 30;
    const parts = 4;
    ctx.fillStyle = this.ink.card;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(x - 12, y - 22, width + 24 + 30, 34);
    ctx.globalAlpha = 1;
    for (let i = 0; i < parts; i++) {
      ctx.fillStyle = i % 2 === 0 ? this.ink.line : this.ink.card;
      ctx.fillRect(x + (width * i) / parts, y, width / parts, 5);
    }
    ctx.strokeStyle = this.ink.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, width, 5);
    ctx.fillStyle = this.ink.line;
    ctx.font = "600 11px Georgia, 'Times New Roman', serif";
    ctx.textBaseline = "bottom";
    ctx.textAlign = "center";
    ctx.fillText("0", x, y - 3);
    ctx.fillText(String(km / 2), x + width / 2, y - 3);
    ctx.textAlign = "left";
    ctx.fillText(`${km} km`, x + width - 6, y - 3);
  }
}
