import type { ProgressEvent, StepTiming } from "../engine/pipeline";
import { el } from "./dom";

/** Shows each generation step as it runs, then how long it took. */
export class ProgressView {
  private readonly items = new Map<string, HTMLLIElement>();

  constructor(
    private readonly list: HTMLElement,
    private readonly summary: HTMLElement,
  ) {}

  start(message: string): void {
    this.items.clear();
    this.list.replaceChildren();
    this.summary.textContent = message;
  }

  update(event: ProgressEvent): void {
    let item = this.items.get(event.stepId);
    if (!item) {
      item = el("li", {}, [el("span", { className: "step", text: event.label }), el("span", { className: "ms" })]);
      this.items.set(event.stepId, item);
      this.list.append(item);
    }
    item.className = event.done ? "done" : "running";
    item.querySelector(".ms")!.textContent = event.done ? `${event.ms!.toFixed(1)} ms` : "…";
    this.summary.textContent = `Step ${event.index + 1} of ${event.total}`;
  }

  finish(timings: StepTiming[], totalMs: number, detail: string): void {
    for (const t of timings) this.update({ stepId: t.id, label: t.label, index: 0, total: 1, done: true, ms: t.ms });
    this.summary.textContent = `${detail} in ${totalMs.toFixed(0)} ms`;
  }

  fail(message: string): void {
    for (const item of this.items.values()) if (item.className === "running") item.className = "failed";
    this.summary.textContent = message;
  }
}
