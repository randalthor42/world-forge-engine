/** A rectangle of the map in map units. */
export interface MapRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface ZoomLimits {
  /** Smallest zoom, relative to fit-to-screen. */
  min: number;
  /** Largest zoom, relative to fit-to-screen. */
  max: number;
}

/**
 * The view onto the map: a centre point in map units and a scale in pixels per
 * map unit, inside a viewport measured in pixels. Pure maths with no drawing,
 * so it can be tested on its own. Map y points down, like the screen.
 */
export class MapCamera {
  private centreX = 0;
  private centreY = 0;
  private scale = 1;
  private fitScale = 1;
  private width = 1;
  private height = 1;
  private mapWidth = 1;
  private mapHeight = 1;

  constructor(private readonly limits: ZoomLimits = { min: 0.5, max: 60 }) {}

  get pixelsPerUnit(): number {
    return this.scale;
  }

  get viewportWidth(): number {
    return this.width;
  }

  get viewportHeight(): number {
    return this.height;
  }

  /** Resize the viewport. A view that was fitted stays fitted. */
  setViewport(width: number, height: number): void {
    const wasFitted = this.isFitted();
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    if (wasFitted) this.fit(this.mapWidth, this.mapHeight);
  }

  isFitted(): boolean {
    return Math.abs(this.scale - this.fitScale) < 1e-9;
  }

  /** Show the whole map, with a small margin. */
  fit(mapWidth: number, mapHeight: number): void {
    this.mapWidth = mapWidth;
    this.mapHeight = mapHeight;
    this.fitScale = Math.min(this.width / mapWidth, this.height / mapHeight) * 0.96;
    this.scale = this.fitScale;
    this.centreX = mapWidth / 2;
    this.centreY = mapHeight / 2;
  }

  /** Zoom by `factor`, keeping the map point under pixel (px, py) in place. */
  zoomAt(factor: number, px = this.width / 2, py = this.height / 2): void {
    const before = this.toMap(px, py);
    const min = this.fitScale * this.limits.min;
    const max = this.fitScale * this.limits.max;
    this.scale = Math.min(max, Math.max(min, this.scale * factor));
    const after = this.toMap(px, py);
    this.centreX += before.x - after.x;
    this.centreY += before.y - after.y;
  }

  /** Move the view so the map follows a drag of (dx, dy) pixels. */
  panBy(dx: number, dy: number): void {
    this.centreX -= dx / this.scale;
    this.centreY -= dy / this.scale;
  }

  toMap(px: number, py: number): { x: number; y: number } {
    return {
      x: this.centreX + (px - this.width / 2) / this.scale,
      y: this.centreY + (py - this.height / 2) / this.scale,
    };
  }

  toScreen(x: number, y: number): { x: number; y: number } {
    return {
      x: (x - this.centreX) * this.scale + this.width / 2,
      y: (y - this.centreY) * this.scale + this.height / 2,
    };
  }

  /** The part of the map that is visible. */
  visible(): MapRect {
    const halfW = this.width / 2 / this.scale;
    const halfH = this.height / 2 / this.scale;
    return {
      left: this.centreX - halfW,
      right: this.centreX + halfW,
      top: this.centreY - halfH,
      bottom: this.centreY + halfH,
    };
  }
}
