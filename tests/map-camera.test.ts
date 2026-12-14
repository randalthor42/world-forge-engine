import { describe, expect, it } from "vitest";
import { MapCamera } from "../src/render/map-camera";

describe("map camera", () => {
  function fitted() {
    const camera = new MapCamera({ min: 0.5, max: 10 });
    camera.setViewport(800, 500);
    camera.fit(1600, 1000);
    return camera;
  }

  it("fits the whole map with a small margin, centred", () => {
    const camera = fitted();
    expect(camera.pixelsPerUnit).toBeCloseTo((800 / 1600) * 0.96);
    expect(camera.toMap(400, 250)).toEqual({ x: 800, y: 500 });
    const view = camera.visible();
    expect(view.left).toBeLessThan(0);
    expect(view.right).toBeGreaterThan(1600);
  });

  it("converts between screen and map both ways", () => {
    const camera = fitted();
    camera.zoomAt(3, 120, 80);
    camera.panBy(37, -12);
    const map = camera.toMap(250, 333);
    const back = camera.toScreen(map.x, map.y);
    expect(back.x).toBeCloseTo(250);
    expect(back.y).toBeCloseTo(333);
  });

  it("keeps the point under the cursor still while zooming", () => {
    const camera = fitted();
    const before = camera.toMap(600, 100);
    camera.zoomAt(2.5, 600, 100);
    const after = camera.toMap(600, 100);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("stays within its zoom limits", () => {
    const camera = fitted();
    const fit = camera.pixelsPerUnit;
    camera.zoomAt(1e6);
    expect(camera.pixelsPerUnit).toBeCloseTo(fit * 10);
    camera.zoomAt(1e-9);
    expect(camera.pixelsPerUnit).toBeCloseTo(fit * 0.5);
  });

  it("stays fitted when the viewport is resized, but not after the user zoomed", () => {
    const camera = fitted();
    camera.setViewport(1600, 1000);
    expect(camera.pixelsPerUnit).toBeCloseTo(0.96);
    camera.zoomAt(2);
    const zoomed = camera.pixelsPerUnit;
    camera.setViewport(400, 300);
    expect(camera.pixelsPerUnit).toBe(zoomed);
  });
});
