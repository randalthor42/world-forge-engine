import * as THREE from "three";
import type { CellPolygons } from "../engine/mesh";
import { SpatialGrid } from "../engine/spatial";
import type { Layer, World } from "../world/types";
import { cellColour, type ViewMode } from "./palettes";

export interface MapRendererOptions {
  onHover?: (cellId: number | null) => void;
  onSelect?: (cellId: number | null) => void;
  /** Called whenever the visible part of the map changes. */
  onViewChange?: () => void;
}

const BACKGROUND = 0x0e1620;
const DRAG_THRESHOLD_PX = 4;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 60;

/**
 * Draws one layer of a world as a flat top-down map with Three.js.
 *
 * Map coordinates have y pointing down (like the screen); the scene uses
 * y up, so geometry is stored with y negated. The view is a centre point in
 * map units plus a scale in pixels per map unit.
 */
export class MapRenderer {
  readonly canvas: HTMLCanvasElement;
  private readonly labelCanvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  private readonly resizeObserver: ResizeObserver;

  private world: World | null = null;
  private polygons: CellPolygons | null = null;
  private grid: SpatialGrid | null = null;
  private layer: Layer = "surface";
  private mode: ViewMode = "terrain";
  private showBorders = true;
  private showLabels = true;

  private cells: THREE.Mesh | null = null;
  private borders: THREE.LineSegments | null = null;
  private readonly hoverLine: THREE.LineLoop;
  private readonly selectLine: THREE.LineLoop;
  private readonly selectFill: THREE.Mesh;
  private hovered: number | null = null;
  private selected: number | null = null;

  private centreX = 0;
  private centreY = 0;
  private scale = 1;
  private fitScale = 1;
  private width = 1;
  private height = 1;
  private frame = 0;
  private drag: { x: number; y: number; cx: number; cy: number; moved: boolean; pointer: number } | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly options: MapRendererOptions = {},
  ) {
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch {
      throw new Error(
        "This browser could not start WebGL, which the map viewer needs. " +
          "Check that hardware acceleration or software WebGL is enabled.",
      );
    }
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(BACKGROUND);
    this.canvas = this.renderer.domElement;
    this.canvas.className = "map-canvas";
    this.labelCanvas = document.createElement("canvas");
    this.labelCanvas.className = "map-labels";
    container.append(this.canvas, this.labelCanvas);

    this.hoverLine = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff }));
    this.hoverLine.position.z = 3;
    this.selectLine = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffd34d }));
    this.selectLine.position.z = 4;
    this.selectFill = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
    );
    this.selectFill.position.z = 2;
    this.scene.add(this.hoverLine, this.selectLine, this.selectFill);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.bindPointer();
    this.resize();
  }

  // ---- data -------------------------------------------------------------

  setWorld(world: World, polygons: CellPolygons): void {
    this.world = world;
    this.polygons = polygons;
    this.grid = new SpatialGrid(
      world.mesh.map((c) => c.x),
      world.mesh.map((c) => c.y),
      world.width,
      world.height,
    );
    this.hovered = null;
    this.selected = null;
    this.rebuild();
    this.fit();
  }

  setLayer(layer: Layer): void {
    this.layer = layer;
    this.recolour();
  }

  setViewMode(mode: ViewMode): void {
    this.mode = mode;
    this.recolour();
  }

  setBordersVisible(visible: boolean): void {
    this.showBorders = visible;
    if (this.borders) this.borders.visible = visible;
    this.requestRender();
  }

  setLabelsVisible(visible: boolean): void {
    this.showLabels = visible;
    this.requestRender();
  }

  setHovered(cellId: number | null): void {
    this.hovered = cellId;
    this.outline(this.hoverLine, cellId);
    this.requestRender();
  }

  setSelected(cellId: number | null): void {
    this.selected = cellId;
    this.outline(this.selectLine, cellId);
    this.fillCell(this.selectFill, cellId);
    this.requestRender();
  }

  get hoveredCell(): number | null {
    return this.hovered;
  }

  get selectedCell(): number | null {
    return this.selected;
  }

  // ---- view -------------------------------------------------------------

  fit(): void {
    const w = this.world?.width ?? 1;
    const h = this.world?.height ?? 1;
    this.fitScale = Math.min(this.width / w, this.height / h) * 0.96;
    this.scale = this.fitScale;
    this.centreX = w / 2;
    this.centreY = h / 2;
    this.updateCamera();
  }

  /** Zoom by `factor`, keeping the map point under (px, py) in place. */
  zoomAt(factor: number, px = this.width / 2, py = this.height / 2): void {
    const before = this.toMap(px, py);
    this.scale = Math.min(this.fitScale * MAX_ZOOM, Math.max(this.fitScale * MIN_ZOOM, this.scale * factor));
    const after = this.toMap(px, py);
    this.centreX += before.x - after.x;
    this.centreY += before.y - after.y;
    this.updateCamera();
  }

  /** The cell under a point given in pixels relative to the map's top-left corner, or null. */
  cellAt(px: number, py: number): number | null {
    if (!this.world || !this.grid) return null;
    const { x, y } = this.toMap(px, py);
    if (x < 0 || y < 0 || x > this.world.width || y > this.world.height) return null;
    const id = this.grid.nearest(x, y);
    return id < 0 ? null : id;
  }

  /** A PNG of exactly what is on screen, labels included. */
  async exportPng(): Promise<Blob> {
    this.renderNow();
    const out = document.createElement("canvas");
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    const ctx = out.getContext("2d");
    if (!ctx) throw new Error("Could not create an image to export");
    ctx.drawImage(this.canvas, 0, 0);
    ctx.drawImage(this.labelCanvas, 0, 0, out.width, out.height);
    return new Promise((resolve, reject) =>
      out.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The browser could not encode the PNG"))), "image/png"),
    );
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.clearMeshes();
    this.renderer.dispose();
    this.canvas.remove();
    this.labelCanvas.remove();
  }

  // ---- internals ----------------------------------------------------------

  private toMap(px: number, py: number): { x: number; y: number } {
    return {
      x: this.centreX + (px - this.width / 2) / this.scale,
      y: this.centreY + (py - this.height / 2) / this.scale,
    };
  }

  private resize(): void {
    const rect = this.container.getBoundingClientRect();
    const wasFitted = Math.abs(this.scale - this.fitScale) < 1e-9;
    this.width = Math.max(1, Math.floor(rect.width));
    this.height = Math.max(1, Math.floor(rect.height));
    this.renderer.setSize(this.width, this.height, false);
    const ratio = this.renderer.getPixelRatio();
    this.labelCanvas.width = Math.floor(this.width * ratio);
    this.labelCanvas.height = Math.floor(this.height * ratio);
    if (wasFitted) this.fit();
    else this.updateCamera();
  }

  private updateCamera(): void {
    const halfW = this.width / 2 / this.scale;
    const halfH = this.height / 2 / this.scale;
    this.camera.left = this.centreX - halfW;
    this.camera.right = this.centreX + halfW;
    this.camera.top = -(this.centreY - halfH);
    this.camera.bottom = -(this.centreY + halfH);
    this.camera.updateProjectionMatrix();
    this.requestRender();
    this.options.onViewChange?.();
  }

  private requestRender(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.renderNow();
    });
  }

  private renderNow(): void {
    this.renderer.render(this.scene, this.camera);
    this.drawLabels();
  }

  private clearMeshes(): void {
    for (const obj of [this.cells, this.borders]) {
      if (!obj) continue;
      this.scene.remove(obj);
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
    }
    this.cells = null;
    this.borders = null;
  }

  /** Build the cell fill (a triangle fan per cell) and the border lines. */
  private rebuild(): void {
    this.clearMeshes();
    const world = this.world;
    const polys = this.polygons;
    if (!world || !polys) return;
    const n = world.mesh.length;
    const { offsets, vertices } = polys;

    const vertexCount = n + offsets[n]!;
    const positions = new Float32Array(vertexCount * 3);
    const indices: number[] = [];
    const lines: number[] = [];
    let v = 0;
    for (let i = 0; i < n; i++) {
      const cell = world.mesh[i]!;
      const centre = v;
      positions.set([cell.x, -cell.y, 0], v * 3);
      v++;
      const start = offsets[i]!;
      const count = offsets[i + 1]! - start;
      for (let k = 0; k < count; k++) {
        const x = vertices[2 * (start + k)]!;
        const y = vertices[2 * (start + k) + 1]!;
        positions.set([x, -y, 0], v * 3);
        const next = (k + 1) % count;
        indices.push(centre, centre + 1 + k, centre + 1 + next);
        lines.push(x, -y, 1, vertices[2 * (start + next)]!, -vertices[2 * (start + next) + 1]!, 1);
        v++;
      }
    }

    const fill = new THREE.BufferGeometry();
    fill.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    fill.setAttribute("color", new THREE.BufferAttribute(new Float32Array(vertexCount * 3), 3));
    fill.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
    this.cells = new THREE.Mesh(fill, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));

    const edge = new THREE.BufferGeometry();
    edge.setAttribute("position", new THREE.BufferAttribute(new Float32Array(lines), 3));
    this.borders = new THREE.LineSegments(
      edge,
      new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22 }),
    );
    this.borders.visible = this.showBorders;
    this.scene.add(this.cells, this.borders);
    this.recolour();
  }

  private recolour(): void {
    const world = this.world;
    const polys = this.polygons;
    if (!world || !polys || !this.cells) return;
    const layer = world.layers[this.layer];
    const colours = this.cells.geometry.getAttribute("color") as THREE.BufferAttribute;
    const data = colours.array as Float32Array;
    let v = 0;
    for (let i = 0; i < world.mesh.length; i++) {
      const rgb = cellColour(this.mode, layer[i]!, world.seaLevel);
      const count = 1 + polys.offsets[i + 1]! - polys.offsets[i]!;
      for (let k = 0; k < count; k++, v++) data.set(rgb, v * 3);
    }
    colours.needsUpdate = true;
    this.requestRender();
  }

  private cellRing(cellId: number): number[] {
    const polys = this.polygons;
    if (!polys) return [];
    const out: number[] = [];
    for (let k = polys.offsets[cellId]!; k < polys.offsets[cellId + 1]!; k++) {
      out.push(polys.vertices[2 * k]!, -polys.vertices[2 * k + 1]!, 0);
    }
    return out;
  }

  private outline(line: THREE.LineLoop, cellId: number | null): void {
    const ring = cellId === null ? [] : this.cellRing(cellId);
    line.geometry.dispose();
    line.geometry = new THREE.BufferGeometry();
    line.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(ring), 3));
    line.visible = ring.length > 0;
  }

  private fillCell(mesh: THREE.Mesh, cellId: number | null): void {
    const ring = cellId === null ? [] : this.cellRing(cellId);
    const count = ring.length / 3;
    const index: number[] = [];
    for (let k = 1; k + 1 < count; k++) index.push(0, k, k + 1);
    mesh.geometry.dispose();
    mesh.geometry = new THREE.BufferGeometry();
    mesh.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(ring), 3));
    mesh.geometry.setIndex(index);
    mesh.visible = count >= 3;
  }

  /** Names of features on the current layer, at the middle of their cells. Empty until features exist. */
  private drawLabels(): void {
    const ctx = this.labelCanvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, this.labelCanvas.width, this.labelCanvas.height);
    const world = this.world;
    if (!world || !this.showLabels || world.features.size === 0) return;
    const ratio = this.renderer.getPixelRatio();
    ctx.save();
    ctx.scale(ratio, ratio);
    ctx.font = "600 13px Georgia, 'Times New Roman', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.fillStyle = "#1d1a16";
    for (const feature of world.features.values()) {
      if (feature.layer !== this.layer || feature.cells.length === 0 || !feature.name) continue;
      let sx = 0;
      let sy = 0;
      for (const id of feature.cells) {
        sx += world.mesh[id]!.x;
        sy += world.mesh[id]!.y;
      }
      const px = (sx / feature.cells.length - this.centreX) * this.scale + this.width / 2;
      const py = (sy / feature.cells.length - this.centreY) * this.scale + this.height / 2;
      ctx.strokeText(feature.name, px, py);
      ctx.fillText(feature.name, px, py);
    }
    ctx.restore();
  }

  private bindPointer(): void {
    const el = this.canvas;
    const local = (e: PointerEvent | WheelEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const p = local(e);
      this.drag = { x: p.x, y: p.y, cx: this.centreX, cy: this.centreY, moved: false, pointer: e.pointerId };
      el.setPointerCapture(e.pointerId);
    });

    el.addEventListener("pointermove", (e) => {
      const p = local(e);
      if (this.drag && this.drag.pointer === e.pointerId) {
        const dx = p.x - this.drag.x;
        const dy = p.y - this.drag.y;
        if (!this.drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        this.drag.moved = true;
        el.classList.add("dragging");
        this.centreX = this.drag.cx - dx / this.scale;
        this.centreY = this.drag.cy - dy / this.scale;
        this.updateCamera();
        return;
      }
      const id = this.cellAt(p.x, p.y);
      if (id !== this.hovered) {
        this.setHovered(id);
        this.options.onHover?.(id);
      }
    });

    const endDrag = (e: PointerEvent) => {
      if (!this.drag || this.drag.pointer !== e.pointerId) return;
      const wasClick = !this.drag.moved && e.type === "pointerup";
      this.drag = null;
      el.classList.remove("dragging");
      if (wasClick) {
        const p = local(e);
        const id = this.cellAt(p.x, p.y);
        this.setSelected(id);
        this.options.onSelect?.(id);
      }
    };
    el.addEventListener("pointerup", endDrag);
    el.addEventListener("pointercancel", endDrag);

    el.addEventListener("pointerleave", () => {
      if (this.drag) return;
      if (this.hovered !== null) {
        this.setHovered(null);
        this.options.onHover?.(null);
      }
    });

    el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const p = local(e);
        const amount = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaY;
        this.zoomAt(Math.exp(-amount * 0.0015), p.x, p.y);
      },
      { passive: false },
    );
  }
}
