import { MapRenderer } from "../render/map-renderer";
import { VIEW_LABELS, VIEW_MODES, type ViewMode } from "../render/palettes";
import { worldToText } from "../world/save";
import { defaultSettings, makeSeed, validateSeed, validateSettings } from "../world/settings";
import type { Layer, World } from "../world/types";
import { renderCellPanel } from "./cell-panel";
import { byId, download, el, safeFilename } from "./dom";
import { renderLegend } from "./legend";
import { ProgressView } from "./progress";
import type { LoadedWorld } from "./protocol";
import { SettingsForm } from "./settings-form";
import { bindShortcuts, keys, type Shortcut } from "./shortcuts";
import { loadRemembered, saveRemembered } from "./storage";
import { CancelledError, GenerationClient, TaskError } from "./worker-client";

const VIEW_KEYS: Record<ViewMode, string> = { terrain: "1", height: "2", moisture: "3" };

export class App {
  private readonly client = new GenerationClient();
  private readonly renderer: MapRenderer;
  private readonly settingsForm: SettingsForm;
  private readonly progress: ProgressView;
  private readonly seedInput = byId<HTMLInputElement>("seed");
  private readonly errors = byId<HTMLElement>("errors");
  private readonly cellPanel = byId<HTMLElement>("cell-panel");
  private readonly hoverInfo = byId<HTMLElement>("hover");
  private readonly busy = byId<HTMLElement>("busy");
  private readonly modeButtons = new Map<ViewMode, HTMLButtonElement>();

  private world: World | null = null;
  private layer: Layer = "surface";
  private mode: ViewMode = "terrain";

  constructor() {
    this.renderer = new MapRenderer(byId("map"), {
      onHover: (id) => this.showHover(id),
      onSelect: (id) => this.showCell(id),
    });
    this.settingsForm = new SettingsForm(byId("settings"), () => this.clearErrors());
    this.progress = new ProgressView(byId("progress"), byId("summary"));
    this.buildViewModes();
    this.bindControls();
    this.bindKeys();

    const remembered = loadRemembered();
    this.seedInput.value = remembered?.seed ?? makeSeed(Math.random);
    this.settingsForm.setAll(remembered?.settings ?? defaultSettings());
    this.setMode(this.mode);
  }

  start(): void {
    void this.generate();
  }

  /** Actions */

  async generate(): Promise<void> {
    const seed = validateSeed(this.seedInput.value);
    const settings = validateSettings(this.settingsForm.read());
    const problems = [...(seed.ok ? [] : seed.errors), ...(settings.ok ? [] : settings.errors)];
    if (!seed.ok || !settings.ok) {
      this.showErrors("Can't generate this map", problems);
      return;
    }
    this.clearErrors();
    this.seedInput.value = seed.value;
    this.progress.start("Starting…");
    this.setBusy(true);
    try {
      const result = await this.client.generate(seed.value, settings.value, (e) => this.progress.update(e));
      this.useWorld(result, `${result.world.mesh.length.toLocaleString("en-US")} cells`);
      saveRemembered({ seed: seed.value, settings: settings.value });
    } catch (err) {
      this.handleFailure(err, "Generation failed");
    }
  }

  async randomSeed(): Promise<void> {
    this.seedInput.value = makeSeed(Math.random);
    await this.generate();
  }

  async openFile(file: File): Promise<void> {
    this.clearErrors();
    this.progress.start(`Opening ${file.name}…`);
    this.setBusy(true);
    try {
      const result = await this.client.open(await file.text());
      this.seedInput.value = result.world.seed;
      this.settingsForm.setAll(result.world.settings);
      this.useWorld(result, `Opened ${file.name}`);
      saveRemembered({ seed: result.world.seed, settings: result.world.settings });
    } catch (err) {
      this.handleFailure(err, `Could not open ${file.name}`);
    }
  }

  save(): void {
    if (!this.world) return;
    download(
      new Blob([worldToText(this.world)], { type: "application/json" }),
      `${safeFilename(this.world.seed)}.world.json`,
    );
  }

  async exportPng(): Promise<void> {
    if (!this.world) return;
    try {
      download(await this.renderer.exportPng(), `${safeFilename(this.world.seed)}-${this.mode}.png`);
    } catch (err) {
      this.showErrors("Export failed", [(err as Error).message]);
    }
  }

  setMode(mode: ViewMode): void {
    this.mode = mode;
    this.renderer.setViewMode(mode);
    for (const [m, button] of this.modeButtons) button.setAttribute("aria-checked", String(m === mode));
    renderLegend(byId("legend"), mode, this.world?.seaLevel ?? defaultSettings().seaLevel);
  }

  /** Helpers */

  private useWorld(result: LoadedWorld, detail: string): void {
    this.world = result.world;
    this.renderer.setWorld(result.world, result.polygons);
    this.renderer.setLayer(this.layer);
    this.progress.finish(result.timings, result.totalMs, detail);
    this.setBusy(false);
    this.showCell(null);
    this.showHover(null);
    renderLegend(byId("legend"), this.mode, result.world.seaLevel);
  }

  private handleFailure(err: unknown, title: string): void {
    /** A newer request took over, so there is nothing to report. */
    if (err instanceof CancelledError) return;
    this.setBusy(false);
    const problems = err instanceof TaskError ? err.problems : [err instanceof Error ? err.message : String(err)];
    this.progress.fail(title);
    this.showErrors(title, problems);
  }

  private setBusy(busy: boolean): void {
    this.busy.hidden = !busy;
    document.body.classList.toggle("is-busy", busy);
  }

  private showErrors(title: string, problems: string[]): void {
    const dismiss = el("button", {
      text: "×",
      className: "icon close",
      attrs: { type: "button", "aria-label": "Dismiss" },
    });
    dismiss.addEventListener("click", () => this.clearErrors());
    const list = el("ul");
    for (const p of problems) list.append(el("li", { text: p }));
    this.errors.replaceChildren(el("div", { className: "panel-head" }, [el("strong", { text: title }), dismiss]), list);
    this.errors.hidden = false;
  }

  private clearErrors(): void {
    this.errors.hidden = true;
    this.errors.replaceChildren();
  }

  private showCell(id: number | null): void {
    if (this.renderer.selectedCell !== id) this.renderer.setSelected(id);
    renderCellPanel(this.cellPanel, this.world, id, this.layer, () => this.showCell(null));
  }

  private showHover(id: number | null): void {
    if (!this.world || id === null) {
      this.hoverInfo.textContent = "";
      return;
    }
    const cell = this.world.layers[this.layer][id]!;
    const kind = cell.height < this.world.seaLevel ? "water" : "land";
    this.hoverInfo.textContent = `Cell ${id} · ${kind} · height ${cell.height.toFixed(2)} · moisture ${cell.moisture.toFixed(2)}`;
  }

  private buildViewModes(): void {
    const container = byId("view-modes");
    for (const mode of VIEW_MODES) {
      const button = el("button", {
        text: VIEW_LABELS[mode],
        title: `${VIEW_LABELS[mode]} (${VIEW_KEYS[mode]})`,
        attrs: { type: "button", role: "radio", "aria-checked": "false" },
      });
      button.addEventListener("click", () => this.setMode(mode));
      this.modeButtons.set(mode, button);
      container.append(button);
    }
  }

  private bindControls(): void {
    const fileInput = byId<HTMLInputElement>("load-file");
    byId("new-map").addEventListener("click", () => void this.generate());
    byId("random-seed").addEventListener("click", () => void this.randomSeed());
    byId("reset-all").addEventListener("click", () => {
      this.settingsForm.resetAll();
      this.clearErrors();
    });
    byId("fit").addEventListener("click", () => this.renderer.fit());
    byId("save").addEventListener("click", () => this.save());
    byId("load").addEventListener("click", () => fileInput.click());
    byId("export").addEventListener("click", () => void this.exportPng());
    fileInput.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      fileInput.value = "";
      if (file) void this.openFile(file);
    });
    this.seedInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") void this.generate();
    });
    const borders = byId<HTMLInputElement>("show-borders");
    const labels = byId<HTMLInputElement>("show-labels");
    borders.addEventListener("change", () => this.renderer.setBordersVisible(borders.checked));
    labels.addEventListener("change", () => this.renderer.setLabelsVisible(labels.checked));
  }

  private bindKeys(): void {
    const borders = byId<HTMLInputElement>("show-borders");
    const labels = byId<HTMLInputElement>("show-labels");
    const toggle = (box: HTMLInputElement) => {
      box.checked = !box.checked;
      box.dispatchEvent(new Event("change"));
    };
    const help = byId<HTMLDialogElement>("help");
    const shortcuts: Shortcut[] = [
      {
        keys: "N",
        label: "New map with the current seed and settings",
        match: keys.plain("n"),
        run: () => void this.generate(),
      },
      { keys: "R", label: "Random seed and new map", match: keys.plain("r"), run: () => void this.randomSeed() },
      { keys: "F", label: "Fit map to screen", match: keys.plain("f"), run: () => this.renderer.fit() },
      ...VIEW_MODES.map((mode) => ({
        keys: VIEW_KEYS[mode],
        label: `${VIEW_LABELS[mode]} colours`,
        match: keys.plain(VIEW_KEYS[mode]),
        run: () => this.setMode(mode),
      })),
      { keys: "B", label: "Show or hide cell borders", match: keys.plain("b"), run: () => toggle(borders) },
      { keys: "L", label: "Show or hide labels", match: keys.plain("l"), run: () => toggle(labels) },
      {
        keys: "+ / −",
        label: "Zoom in or out",
        match: (e) => ["+", "="].includes(e.key),
        run: () => this.renderer.zoomAt(1.25),
      },
      { keys: "", label: "", match: (e) => ["-", "_"].includes(e.key), run: () => this.renderer.zoomAt(0.8) },
      { keys: "E", label: "Export the view as PNG", match: keys.plain("e"), run: () => void this.exportPng() },
      { keys: "Ctrl+S", label: "Save the world", match: keys.withCtrl("s"), run: () => this.save() },
      { keys: "Ctrl+O", label: "Open a saved world", match: keys.withCtrl("o"), run: () => byId("load-file").click() },
      { keys: "Esc", label: "Clear the selection", match: (e) => e.key === "Escape", run: () => this.showCell(null) },
      {
        keys: "?",
        label: "Show this list",
        match: (e) => e.key === "?",
        run: () => (help.open ? help.close() : help.showModal()),
      },
    ];
    bindShortcuts(shortcuts);
    const list = byId("help-list");
    for (const s of shortcuts)
      if (s.keys) list.append(el("dt", {}, [el("kbd", { text: s.keys })]), el("dd", { text: s.label }));
  }
}
