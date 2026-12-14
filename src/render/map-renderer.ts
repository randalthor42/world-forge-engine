import * as THREE from "three";
import type { CellPolygons } from "../engine/mesh";
import type { Layer, World } from "../world/types";
import { buildCellBuffers, type CellBuffers } from "./buffers";
import type { Coastlines } from "./coastline-builder";
import { CellHighlight } from "./cell-highlight";
import { CellPicker } from "./cell-picker";
import { CellSurface } from "./cell-surface";
import { MapCamera } from "./map-camera";
import type { DecorationId, MapStyle } from "./map-style";
import { CompassLayer, CoastlineLayer, FrameLayer, PaperLayer, VignetteLayer, WaveLayer } from "./decorations";
import { ScaleBarLayer } from "./scale-bar";
import { TerrainFillLayer } from "./terrain-fills";
import { LabelLayer, OverlayCanvas } from "./overlay";
import { PointerController } from "./pointer-controller";

export interface MapRendererOptions {
  style: MapStyle;
  onHover?: (cellId: number | null) => void;
  onSelect?: (cellId: number | null) => void;
}

/** What the rest of the app may ask of the map view. Another renderer, or a fake in tests, implements this. */
export interface MapView {
  readonly selectedCell: number | null;
  setWorld(world: World, polygons: CellPolygons, buffers?: CellBuffers, coastlines?: Coastlines): void;
  setLayer(layer: Layer): void;
  setStyle(style: MapStyle): void;
  setBordersVisible(visible: boolean): void;
  setLabelsVisible(visible: boolean): void;
  setSelected(cellId: number | null): void;
  fit(): void;
  zoomBy(factor: number): void;
  exportPng(): Promise<Blob>;
  dispose(): void;
}

const BACKGROUND = 0x0e1620;
const DECORATIONS: readonly DecorationId[] = ["paper", "vignette", "waves", "coastline", "frame", "compass", "scale"];

/**
 * Shows one layer of a world as a flat top-down map.
 *
 * A facade over small parts that each do one job: MapCamera (the view),
 * CellSurface (filled cells and borders), CellHighlight (hover and selection),
 * OverlayCanvas (labels and other 2D layers), CellPicker (what is under the
 * pointer) and PointerController (input). This class owns the WebGL context
 * and decides when to draw.
 *
 * Map coordinates have y pointing down; the scene has y up, so geometry is stored with y negated.
 */
export class MapRenderer implements MapView {
  readonly canvas: HTMLCanvasElement;
  readonly camera = new MapCamera();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly sceneCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  private readonly surface: CellSurface;
  private readonly highlight: CellHighlight;
  /** Stepped height fills under the cells, for styles that paint them; the cells are then see-through. */
  private readonly fills = new OverlayCanvas("map-fills").add(new TerrainFillLayer());
  /** Paper grain and vignette on their own canvas, blended with "multiply" so they tint the map below. */
  private readonly paper = new OverlayCanvas("map-paper").add(new PaperLayer()).add(new VignetteLayer());
  /** Ink drawn above the map: waves, coastline, frame, compass, scale bar, then labels on top. */
  private readonly overlay = new OverlayCanvas("map-labels")
    .add(new WaveLayer())
    .add(new CoastlineLayer())
    .add(new FrameLayer())
    .add(new CompassLayer())
    .add(new ScaleBarLayer())
    .add(new LabelLayer());
  private readonly resizeObserver: ResizeObserver;

  private world: World | null = null;
  private picker: CellPicker | null = null;
  private layer: Layer = "surface";
  private style: MapStyle;
  private selected: number | null = null;
  private frame = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly options: MapRendererOptions,
  ) {
    this.style = options.style;
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch {
      throw new Error(
        "This browser could not start WebGL, which the map viewer needs. " +
          "Check that hardware acceleration or software WebGL is enabled.",
      );
    }
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(BACKGROUND, 0);
    container.style.background = `#${BACKGROUND.toString(16).padStart(6, "0")}`;
    this.canvas = this.renderer.domElement;
    this.canvas.className = "map-canvas";
    container.append(this.fills.canvas, this.canvas, this.paper.canvas, this.overlay.canvas);

    this.surface = new CellSurface(this.scene);
    this.highlight = new CellHighlight(this.scene);
    new PointerController(this.canvas, {
      camera: this.camera,
      cellAt: (px, py) => this.cellAt(px, py),
      viewChanged: () => this.viewChanged(),
      hover: (id) => {
        this.highlight.hover(id);
        this.requestRender();
        this.options.onHover?.(id);
      },
      select: (id) => {
        this.setSelected(id);
        this.options.onSelect?.(id);
      },
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  /**
   * Show a world. Pass `buffers` and `coastlines` when they were already built (for example in the
   * worker); otherwise they are built here.
   */
  setWorld(world: World, polygons: CellPolygons, buffers?: CellBuffers, coastlines?: Coastlines): void {
    this.world = world;
    this.picker = new CellPicker(world);
    this.selected = null;
    this.surface.load(buffers ?? buildCellBuffers(world.mesh, polygons));
    this.highlight.setPolygons(polygons);
    const data = coastlines ? { world, polygons, coastlines } : { world, polygons };
    for (const canvas of this.overlays()) canvas.prepare(data);
    this.repaint();
    this.fit();
  }

  setLayer(layer: Layer): void {
    this.layer = layer;
    this.repaint();
  }

  setStyle(style: MapStyle): void {
    this.style = style;
    const wanted = new Set<DecorationId>(style.look?.decorations ?? []);
    for (const id of DECORATIONS) {
      const layer = this.paper.find(id) ?? this.overlay.find(id);
      if (layer) layer.visible = wanted.has(id);
    }
    for (const canvas of this.overlays()) canvas.applyLook(style.look ?? {});
    this.surface.setCellsVisible(!style.look?.fills);
    this.repaint();
  }

  setBordersVisible(visible: boolean): void {
    this.surface.setBordersVisible(visible);
    this.requestRender();
  }

  setLabelsVisible(visible: boolean): void {
    const labels = this.overlay.find("labels");
    if (labels) labels.visible = visible;
    this.requestRender();
  }

  setSelected(cellId: number | null): void {
    this.selected = cellId;
    this.highlight.select(cellId);
    this.requestRender();
  }

  get selectedCell(): number | null {
    return this.selected;
  }

  fit(): void {
    this.camera.fit(this.world?.width ?? 1, this.world?.height ?? 1);
    this.viewChanged();
  }

  zoomBy(factor: number): void {
    this.camera.zoomAt(factor);
    this.viewChanged();
  }

  /** The cell under a point given in pixels from the map's top-left corner, or null. */
  cellAt(px: number, py: number): number | null {
    if (!this.picker) return null;
    const { x, y } = this.camera.toMap(px, py);
    return this.picker.cellAt(x, y);
  }

  /** A PNG of exactly what is on screen, overlays included. */
  async exportPng(): Promise<Blob> {
    this.renderNow();
    const out = document.createElement("canvas");
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    const ctx = out.getContext("2d");
    if (!ctx) throw new Error("Could not create an image to export");
    ctx.fillStyle = `#${BACKGROUND.toString(16).padStart(6, "0")}`;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(this.fills.canvas, 0, 0, out.width, out.height);
    ctx.drawImage(this.canvas, 0, 0);
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(this.paper.canvas, 0, 0, out.width, out.height);
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(this.overlay.canvas, 0, 0, out.width, out.height);
    return new Promise((resolve, reject) =>
      out.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("The browser could not encode the PNG"))),
        "image/png",
      ),
    );
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.surface.dispose();
    this.renderer.dispose();
    this.canvas.remove();
    for (const canvas of this.overlays()) canvas.canvas.remove();
  }

  private repaint(): void {
    if (this.world) this.surface.paint(this.world, this.layer, this.style);
    this.requestRender();
  }

  private resize(): void {
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    this.renderer.setSize(width, height, false);
    for (const canvas of this.overlays()) canvas.resize(width, height, this.renderer.getPixelRatio());
    this.camera.setViewport(width, height);
    this.viewChanged();
  }

  private viewChanged(): void {
    const view = this.camera.visible();
    this.sceneCamera.left = view.left;
    this.sceneCamera.right = view.right;
    this.sceneCamera.top = -view.top;
    this.sceneCamera.bottom = -view.bottom;
    this.sceneCamera.updateProjectionMatrix();
    this.requestRender();
  }

  private requestRender(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.renderNow();
    });
  }

  private renderNow(): void {
    this.renderer.render(this.scene, this.sceneCamera);
    const frame = this.world ? { world: this.world, layer: this.layer, camera: this.camera } : null;
    for (const canvas of this.overlays()) canvas.draw(frame);
  }

  /** The 2D canvases, bottom to top. */
  private overlays(): OverlayCanvas[] {
    return [this.fills, this.paper, this.overlay];
  }
}
