import { legendFor, type ViewMode } from "../render/palettes";
import { el } from "./dom";

export function renderLegend(container: HTMLElement, mode: ViewMode, seaLevel: number): void {
  const legend = legendFor(mode, seaLevel);
  const bar = el("div", { className: "legend-bar" });
  bar.style.background = legend.gradient;
  const ticks = el("div", { className: "legend-ticks" });
  for (const tick of legend.ticks) {
    const label = el("span", { text: tick.label });
    label.style.left = `${tick.at * 100}%`;
    label.classList.add(tick.at <= 0.05 ? "start" : tick.at >= 0.95 ? "end" : "mid");
    ticks.append(label);
  }
  container.replaceChildren(el("h3", { text: legend.title }), bar, ticks, el("p", { text: legend.note }));
}
