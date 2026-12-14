import type { MapStyle } from "../render/map-style";
import { el } from "./dom";

/** The colour key for the current map style. */
export class LegendView {
  constructor(private readonly container: HTMLElement) {}

  show(style: MapStyle, seaLevel: number): void {
    const legend = style.legend({ seaLevel });
    const bar = el("div", { className: "legend-bar" });
    bar.style.background = legend.gradient;
    const ticks = el("div", { className: "legend-ticks" });
    for (const tick of legend.ticks) {
      const label = el("span", { text: tick.label });
      label.style.left = `${tick.at * 100}%`;
      label.classList.add(tick.at <= 0.05 ? "start" : tick.at >= 0.95 ? "end" : "mid");
      ticks.append(label);
    }
    this.container.replaceChildren(el("h3", { text: legend.title }), bar, ticks, el("p", { text: legend.note }));
  }
}
