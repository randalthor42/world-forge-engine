import { el } from "./dom";

/** The dismissable box that lists what went wrong. */
export class ErrorBanner {
  constructor(private readonly box: HTMLElement) {}

  show(title: string, problems: string[]): void {
    const dismiss = el("button", {
      text: "×",
      className: "icon close",
      attrs: { type: "button", "aria-label": "Dismiss" },
    });
    dismiss.addEventListener("click", () => this.clear());
    const list = el("ul");
    for (const p of problems) list.append(el("li", { text: p }));
    this.box.replaceChildren(el("div", { className: "panel-head" }, [el("strong", { text: title }), dismiss]), list);
    this.box.hidden = false;
  }

  clear(): void {
    this.box.hidden = true;
    this.box.replaceChildren();
  }
}
