import * as THREE from "three";
import type { Layer, World } from "../world/types";
import type { CellBuffers } from "./buffers";
import { CellColourer } from "./cell-colourer";
import type { MapStyle } from "./map-style";

/** The filled cells and their border lines, coloured by a map style. */
export class CellSurface {
  private fill: THREE.Mesh | null = null;
  private borders: THREE.LineSegments | null = null;
  private buffers: CellBuffers | null = null;
  private bordersVisible = true;
  private cellsVisible = true;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly colourer: CellColourer = new CellColourer(),
  ) {}

  load(buffers: CellBuffers): void {
    this.dispose();
    this.buffers = buffers;
    const vertexCount = buffers.positions.length / 3;
    const fill = new THREE.BufferGeometry();
    fill.setAttribute("position", new THREE.BufferAttribute(buffers.positions, 3));
    fill.setAttribute("color", new THREE.BufferAttribute(new Float32Array(vertexCount * 3), 3));
    fill.setIndex(new THREE.BufferAttribute(buffers.indices, 1));
    this.fill = new THREE.Mesh(fill, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));

    const edges = new THREE.BufferGeometry();
    edges.setAttribute("position", new THREE.BufferAttribute(buffers.borders, 3));
    this.borders = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22 }),
    );
    this.borders.visible = this.bordersVisible;
    this.fill.visible = this.cellsVisible;
    this.scene.add(this.fill, this.borders);
  }

  /** Colour every cell of `layer` with `style`. */
  paint(world: World, layer: Layer, style: MapStyle): void {
    if (!this.fill || !this.buffers) return;
    const colours = this.fill.geometry.getAttribute("color") as THREE.BufferAttribute;
    (colours.array as Float32Array).set(this.colourer.colour(world, layer, style, this.buffers));
    colours.needsUpdate = true;
  }

  /** Hide the filled cells when something else paints the ground; borders and picking are unaffected. */
  setCellsVisible(visible: boolean): void {
    this.cellsVisible = visible;
    if (this.fill) this.fill.visible = visible;
  }

  setBordersVisible(visible: boolean): void {
    this.bordersVisible = visible;
    if (this.borders) this.borders.visible = visible;
  }

  dispose(): void {
    for (const obj of [this.fill, this.borders]) {
      if (!obj) continue;
      this.scene.remove(obj);
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
    }
    this.fill = null;
    this.borders = null;
  }
}
