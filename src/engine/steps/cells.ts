import type { MeshBuilder } from "../mesh";
import { need, type GenerationStep, type StepContext } from "../pipeline";
import { emptyLayerCell } from "../../world/types";

/** Turns the points into the shared mesh and creates an empty surface layer over it. */
export class CellsStep implements GenerationStep {
  readonly id = "cells";
  readonly label = "Cells";

  constructor(private readonly meshBuilder: MeshBuilder) {}

  run({ width, height, state }: StepContext): void {
    const xs = need(state.xs, "points", this.id);
    const ys = need(state.ys, "points", this.id);
    const { cells, polygons } = this.meshBuilder.build(xs, ys, width, height);
    state.mesh = cells;
    state.polygons = polygons;
    state.surface = cells.map(() => emptyLayerCell());
  }
}
