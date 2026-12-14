import type { TracedLine } from "./boundary-tracer";
import type { MapCamera } from "./map-camera";

/** Move the canvas into map units: after this, drawing at (x, y) lands on map point (x, y). */
export function toMapSpace(ctx: CanvasRenderingContext2D, camera: MapCamera): void {
  const origin = camera.toScreen(0, 0);
  ctx.translate(origin.x, origin.y);
  ctx.scale(camera.pixelsPerUnit, camera.pixelsPerUnit);
}

/** One path holding every line, closed lines closed. Fill it with "evenodd" so holes stay open. */
export function toPath(lines: readonly TracedLine[]): Path2D {
  const path = new Path2D();
  for (const line of lines) {
    const p = line.points;
    if (p.length < 4) continue;
    path.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < p.length; i += 2) path.lineTo(p[i]!, p[i + 1]!);
    if (line.closed) path.closePath();
  }
  return path;
}
