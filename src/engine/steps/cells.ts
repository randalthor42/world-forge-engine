import { buildMesh } from "../mesh";
import { need, type Step } from "../pipeline";
import { emptyLayerCell } from "../../world/types";

/** Triangulate the points into the shared mesh and create an empty surface layer over it. */
export const cellsStep: Step = {
  id: "cells",
  label: "Cells",
  run({ width, height, state }) {
    const xs = need(state.xs, "points", "cells");
    const ys = need(state.ys, "points", "cells");
    const { cells, polygons } = buildMesh(xs, ys, width, height);
    state.mesh = cells;
    state.polygons = polygons;
    state.surface = cells.map(() => emptyLayerCell());
  },
};
