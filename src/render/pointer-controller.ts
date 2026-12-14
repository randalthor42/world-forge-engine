import type { MapCamera } from "./map-camera";

export interface PointerTarget {
  camera: MapCamera;
  /** The cell under a pixel position, or null. */
  cellAt(px: number, py: number): number | null;
  /** Called after the camera moved. */
  viewChanged(): void;
  hover(cellId: number | null): void;
  select(cellId: number | null): void;
}

const DRAG_THRESHOLD_PX = 4;

/** Turns mouse, pen and touch input on the map into pan, zoom, hover and select. */
export class PointerController {
  private drag: { x: number; y: number; moved: boolean; pointer: number } | null = null;
  private hovered: number | null = null;

  constructor(
    private readonly element: HTMLElement,
    private readonly target: PointerTarget,
  ) {
    element.addEventListener("pointerdown", (e) => this.down(e));
    element.addEventListener("pointermove", (e) => this.move(e));
    element.addEventListener("pointerup", (e) => this.up(e));
    element.addEventListener("pointercancel", (e) => this.up(e));
    element.addEventListener("pointerleave", () => this.leave());
    element.addEventListener("wheel", (e) => this.wheel(e), { passive: false });
  }

  private local(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const r = this.element.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private down(e: PointerEvent): void {
    if (e.button !== 0) return;
    const p = this.local(e);
    this.drag = { x: p.x, y: p.y, moved: false, pointer: e.pointerId };
    this.element.setPointerCapture(e.pointerId);
  }

  private move(e: PointerEvent): void {
    const p = this.local(e);
    if (this.drag && this.drag.pointer === e.pointerId) {
      const dx = p.x - this.drag.x;
      const dy = p.y - this.drag.y;
      if (!this.drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      this.drag.moved = true;
      this.element.classList.add("dragging");
      this.target.camera.panBy(dx, dy);
      this.drag.x = p.x;
      this.drag.y = p.y;
      this.target.viewChanged();
      return;
    }
    const id = this.target.cellAt(p.x, p.y);
    if (id !== this.hovered) {
      this.hovered = id;
      this.target.hover(id);
    }
  }

  private up(e: PointerEvent): void {
    if (!this.drag || this.drag.pointer !== e.pointerId) return;
    const wasClick = !this.drag.moved && e.type === "pointerup";
    this.drag = null;
    this.element.classList.remove("dragging");
    if (wasClick) {
      const p = this.local(e);
      this.target.select(this.target.cellAt(p.x, p.y));
    }
  }

  private leave(): void {
    if (this.drag || this.hovered === null) return;
    this.hovered = null;
    this.target.hover(null);
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const p = this.local(e);
    const amount = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaY;
    this.target.camera.zoomAt(Math.exp(-amount * 0.0015), p.x, p.y);
    this.target.viewChanged();
  }
}
