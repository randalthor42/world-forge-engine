import type { Layer, World } from "../world/types";
import { el } from "./dom";

/** The side panel listing everything known about the selected cell. */
export function renderCellPanel(
  panel: HTMLElement,
  world: World | null,
  cellId: number | null,
  layer: Layer,
  onClose: () => void,
): void {
  panel.replaceChildren();
  if (!world || cellId === null) {
    panel.hidden = true;
    return;
  }
  const mesh = world.mesh[cellId]!;
  const cell = world.layers[layer][cellId]!;
  const water = cell.height < world.seaLevel;
  const owners = Object.entries(cell.owner);

  const rows: Array<[string, string]> = [
    ["Layer", layer],
    ["Kind", water ? "Water" : "Land"],
    ["Position", `${mesh.x.toFixed(1)}, ${mesh.y.toFixed(1)}`],
    ["Height", `${cell.height.toFixed(3)} (sea level ${world.seaLevel.toFixed(2)})`],
    ["Moisture", cell.moisture.toFixed(3)],
    ["Map edge", mesh.isEdge ? "Yes" : "No"],
    ["Neighbours", `${mesh.neighbours.length}: ${[...mesh.neighbours].sort((a, b) => a - b).join(", ")}`],
    ["Tags", cell.tags.size ? [...cell.tags].sort().join(", ") : "None"],
    ["Owners", owners.length ? owners.map(([slot, id]) => `${slot}: ${id}`).join(", ") : "None"],
  ];

  const close = el("button", {
    text: "×",
    className: "icon close",
    title: "Clear selection (Esc)",
    attrs: { type: "button", "aria-label": "Clear selection" },
  });
  close.addEventListener("click", onClose);
  const list = el("dl");
  for (const [k, v] of rows) list.append(el("dt", { text: k }), el("dd", { text: v }));
  panel.append(el("div", { className: "panel-head" }, [el("h2", { text: `Cell ${cellId}` }), close]), list);
  panel.hidden = false;
}
