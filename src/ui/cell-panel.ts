import type { Layer, World } from "../world/types";
import { el } from "./dom";

/** The side panel listing everything known about the selected cell. */
export class CellPanel {
  constructor(
    private readonly panel: HTMLElement,
    private readonly onClose: () => void,
  ) {}

  show(world: World | null, cellId: number | null, layer: Layer): void {
    this.panel.replaceChildren();
    if (!world || cellId === null) {
      this.panel.hidden = true;
      return;
    }
    const close = el("button", {
      text: "×",
      className: "icon close",
      title: "Clear selection (Esc)",
      attrs: { type: "button", "aria-label": "Clear selection" },
    });
    close.addEventListener("click", this.onClose);
    const list = el("dl");
    for (const [k, v] of CellPanel.rows(world, cellId, layer))
      list.append(el("dt", { text: k }), el("dd", { text: v }));
    this.panel.append(el("div", { className: "panel-head" }, [el("h2", { text: `Cell ${cellId}` }), close]), list);
    this.panel.hidden = false;
  }

  /** The label and value pairs shown for a cell. */
  static rows(world: World, cellId: number, layer: Layer): Array<[string, string]> {
    const mesh = world.mesh[cellId]!;
    const cell = world.layers[layer][cellId]!;
    const owners = Object.entries(cell.owner);
    return [
      ["Layer", layer],
      ["Kind", cell.height < world.seaLevel ? "Water" : "Land"],
      ["Position", `${mesh.x.toFixed(1)}, ${mesh.y.toFixed(1)}`],
      ["Height", `${cell.height.toFixed(3)} (sea level ${world.seaLevel.toFixed(2)})`],
      ["Moisture", cell.moisture.toFixed(3)],
      ["Map edge", mesh.isEdge ? "Yes" : "No"],
      ["Neighbours", `${mesh.neighbours.length}: ${[...mesh.neighbours].sort((a, b) => a - b).join(", ")}`],
      ["Tags", cell.tags.size ? [...cell.tags].sort().join(", ") : "None"],
      ["Owners", owners.length ? owners.map(([slot, id]) => `${slot}: ${id}`).join(", ") : "None"],
    ];
  }
}
