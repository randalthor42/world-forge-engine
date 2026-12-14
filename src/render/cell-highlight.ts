import * as THREE from "three";
import type { CellPolygons } from "../engine/mesh";

/** Outlines the hovered cell and fills the selected one. */
export class CellHighlight {
  private readonly hoverLine: THREE.LineLoop;
  private readonly selectLine: THREE.LineLoop;
  private readonly selectFill: THREE.Mesh;
  private polygons: CellPolygons | null = null;

  constructor(scene: THREE.Scene) {
    this.hoverLine = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff }));
    this.hoverLine.position.z = 3;
    this.selectLine = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffd34d }));
    this.selectLine.position.z = 4;
    this.selectFill = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
    );
    this.selectFill.position.z = 2;
    scene.add(this.hoverLine, this.selectLine, this.selectFill);
  }

  setPolygons(polygons: CellPolygons): void {
    this.polygons = polygons;
    this.hover(null);
    this.select(null);
  }

  hover(cellId: number | null): void {
    this.setRing(this.hoverLine, cellId);
  }

  select(cellId: number | null): void {
    const ring = this.setRing(this.selectLine, cellId);
    const count = ring.length / 3;
    const index: number[] = [];
    for (let k = 1; k + 1 < count; k++) index.push(0, k, k + 1);
    this.selectFill.geometry.dispose();
    this.selectFill.geometry = new THREE.BufferGeometry();
    this.selectFill.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(ring), 3));
    this.selectFill.geometry.setIndex(index);
    this.selectFill.visible = count >= 3;
  }

  private setRing(line: THREE.LineLoop, cellId: number | null): number[] {
    const ring = cellId === null ? [] : this.ring(cellId);
    line.geometry.dispose();
    line.geometry = new THREE.BufferGeometry();
    line.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(ring), 3));
    line.visible = ring.length > 0;
    return ring;
  }

  private ring(cellId: number): number[] {
    const polys = this.polygons;
    if (!polys) return [];
    const out: number[] = [];
    for (let k = polys.offsets[cellId]!; k < polys.offsets[cellId + 1]!; k++) {
      out.push(polys.vertices[2 * k]!, -polys.vertices[2 * k + 1]!, 0);
    }
    return out;
  }
}
