import type { CellPolygons } from "../engine/mesh";
import type { Coastlines } from "./coastline-builder";
import type { StyleLook } from "./map-style";
import type { Layer, World } from "../world/types";
import type { MapCamera } from "./map-camera";

/** A world and the drawing data made from it, possibly in the worker. */
export interface WorldDrawData {
  world: World;
  polygons: CellPolygons;
  /** Present when already built elsewhere; layers build their own otherwise. */
  coastlines?: Coastlines;
}

/** What an overlay layer needs to draw one frame. */
export interface OverlayFrame {
  world: World;
  layer: Layer;
  camera: MapCamera;
}

/**
 * Something drawn with the 2D canvas above the cells: labels today, and later
 * routes, markers or decorations. New overlays implement this and are added to
 * the OverlayCanvas; nothing else changes.
 */
export interface OverlayLayer {
  readonly id: string;
  visible: boolean;
  /** Work out anything that depends only on the world, once per world rather than once per frame. */
  prepare?(data: WorldDrawData): void;
  /** Take colours or other settings from the current map style. */
  applyLook?(look: StyleLook): void;
  draw(ctx: CanvasRenderingContext2D, frame: OverlayFrame): void;
}

/** A transparent canvas over the map that draws its overlay layers in order, in CSS pixels. */
export class OverlayCanvas {
  readonly canvas: HTMLCanvasElement;
  private readonly layers: OverlayLayer[] = [];
  private ratio = 1;

  constructor(className: string) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = className;
  }

  add(layer: OverlayLayer): this {
    this.layers.push(layer);
    return this;
  }

  find(id: string): OverlayLayer | undefined {
    return this.layers.find((l) => l.id === id);
  }

  prepare(data: WorldDrawData): void {
    for (const layer of this.layers) layer.prepare?.(data);
  }

  applyLook(look: StyleLook): void {
    for (const layer of this.layers) layer.applyLook?.(look);
  }

  resize(width: number, height: number, ratio: number): void {
    this.ratio = ratio;
    this.canvas.width = Math.floor(width * ratio);
    this.canvas.height = Math.floor(height * ratio);
  }

  draw(frame: OverlayFrame | null): void {
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!frame) return;
    for (const layer of this.layers) {
      if (!layer.visible) continue;
      ctx.save();
      ctx.scale(this.ratio, this.ratio);
      layer.draw(ctx, frame);
      ctx.restore();
    }
  }
}

/** Names of features on the current layer, at the middle of their cells. Empty until features exist. */
export class LabelLayer implements OverlayLayer {
  readonly id = "labels";
  visible = true;

  draw(ctx: CanvasRenderingContext2D, { world, layer, camera }: OverlayFrame): void {
    if (world.features.size === 0) return;
    ctx.font = "600 13px Georgia, 'Times New Roman', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.fillStyle = "#1d1a16";
    for (const feature of world.features.values()) {
      if (feature.layer !== layer || feature.cells.length === 0 || !feature.name) continue;
      let sx = 0;
      let sy = 0;
      for (const id of feature.cells) {
        sx += world.mesh[id]!.x;
        sy += world.mesh[id]!.y;
      }
      const p = camera.toScreen(sx / feature.cells.length, sy / feature.cells.length);
      ctx.strokeText(feature.name, p.x, p.y);
      ctx.fillText(feature.name, p.x, p.y);
    }
  }
}
