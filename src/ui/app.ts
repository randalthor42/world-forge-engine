import { MapRenderer, type MapRendererOptions, type MapView } from "../render/map-renderer";
import { StyleRegistry, type MapStyle } from "../render/map-style";
import { WorldSerializer, type WorldCodec } from "../world/save";
import { defaultSettings, SeedNamer, WorldInputValidator, type InputChecker, type SeedSource } from "../world/settings";
import type { Layer, World } from "../world/types";
import { CellPanel } from "./cell-panel";
import { byId, el, FileDownloader, type Downloader } from "./dom";
import { ErrorBanner } from "./error-banner";
import { LegendView } from "./legend";
import { ProgressView } from "./progress";
import type { WorldPayload } from "./protocol";
import { SettingsForm } from "./settings-form";
import { ctrlKey, plainKey, ShortcutManager } from "./shortcuts";
import { SettingsMemory, type SettingsStore } from "./storage";
import { CancelledError, GenerationClient, TaskError, type WorldSource } from "./worker-client";

/**
 * Everything the app is built from, each named by what it does rather than how.
 * Tests or other pages can pass their own parts.
 */
export interface AppParts {
  client: WorldSource;
  styles: StyleRegistry;
  serializer: WorldCodec;
  validator: InputChecker;
  memory: SettingsStore;
  seeds: SeedSource;
  downloader: Downloader;
  /** Makes the map view inside the given element. */
  createMap: (container: HTMLElement, options: MapRendererOptions) => MapView;
}

export function defaultAppParts(): AppParts {
  return {
    client: new GenerationClient(),
    styles: StyleRegistry.standard(),
    serializer: new WorldSerializer(),
    validator: new WorldInputValidator(),
    memory: new SettingsMemory(localStorage),
    seeds: new SeedNamer(Math.random),
    downloader: new FileDownloader(),
    createMap: (container, options) => new MapRenderer(container, options),
  };
}

/**
 * Coordinates the page: reads the controls, asks the worker for worlds, and
 * hands results to the renderer and panels. It holds the current world, style
 * and layer, and leaves drawing, validation and storage to the parts it was given.
 */
export class App {
  private readonly renderer: MapView;
  private readonly settingsForm: SettingsForm;
  private readonly progress = new ProgressView(byId("progress"), byId("summary"));
  private readonly errors = new ErrorBanner(byId("errors"));
  private readonly legend = new LegendView(byId("legend"));
  private readonly cellPanel = new CellPanel(byId("cell-panel"), () => this.showCell(null));
  private readonly shortcuts = new ShortcutManager();
  private readonly seedInput = byId<HTMLInputElement>("seed");
  private readonly hoverInfo = byId<HTMLElement>("hover");
  private readonly busy = byId<HTMLElement>("busy");
  private readonly bordersBox = byId<HTMLInputElement>("show-borders");
  private readonly labelsBox = byId<HTMLInputElement>("show-labels");
  private readonly fileInput = byId<HTMLInputElement>("load-file");
  private readonly styleButtons = new Map<string, HTMLButtonElement>();

  private world: World | null = null;
  private layer: Layer = "surface";
  private style: MapStyle;

  constructor(private readonly parts: AppParts = defaultAppParts()) {
    this.style = parts.styles.default;
    this.renderer = parts.createMap(byId("map"), {
      style: this.style,
      onHover: (id) => this.showHover(id),
      onSelect: (id) => this.showCell(id),
    });
    this.settingsForm = new SettingsForm(byId("settings"), () => this.errors.clear());
    this.buildStyleButtons();
    this.bindControls();
    this.bindShortcuts();

    const remembered = parts.memory.load();
    this.seedInput.value = remembered?.seed ?? parts.seeds.next();
    this.settingsForm.setAll(remembered?.settings ?? defaultSettings());
    this.setStyle(this.style);
    this.renderer.setBordersVisible(this.bordersBox.checked);
    this.renderer.setLabelsVisible(this.labelsBox.checked);
  }

  start(): void {
    void this.generate();
  }

  async generate(): Promise<void> {
    const input = this.parts.validator.check(this.seedInput.value, this.settingsForm.read());
    if (!input.ok) {
      this.errors.show("Can't generate this map", input.errors);
      return;
    }
    const { seed, settings } = input.value;
    this.errors.clear();
    this.seedInput.value = seed;
    this.progress.start("Starting…");
    this.setBusy(true);
    try {
      const result = await this.parts.client.generate(seed, settings, (e) => this.progress.update(e));
      this.useWorld(result, `${result.world.mesh.length.toLocaleString("en-US")} cells`);
      this.parts.memory.save({ seed, settings });
    } catch (err) {
      this.handleFailure(err, "Generation failed");
    }
  }

  async randomSeed(): Promise<void> {
    this.seedInput.value = this.parts.seeds.next();
    await this.generate();
  }

  async openFile(file: File): Promise<void> {
    this.errors.clear();
    this.progress.start(`Opening ${file.name}…`);
    this.setBusy(true);
    try {
      const result = await this.parts.client.open(await file.text());
      this.seedInput.value = result.world.seed;
      this.settingsForm.setAll(result.world.settings);
      this.useWorld(result, `Opened ${file.name}`);
      this.parts.memory.save({ seed: result.world.seed, settings: result.world.settings });
    } catch (err) {
      this.handleFailure(err, `Could not open ${file.name}`);
    }
  }

  save(): void {
    if (!this.world) return;
    const blob = new Blob([this.parts.serializer.toText(this.world)], { type: "application/json" });
    this.parts.downloader.save(blob, `${FileDownloader.safeName(this.world.seed)}.world.json`);
  }

  async exportPng(): Promise<void> {
    if (!this.world) return;
    try {
      const name = `${FileDownloader.safeName(this.world.seed)}-${this.style.id}.png`;
      this.parts.downloader.save(await this.renderer.exportPng(), name);
    } catch (err) {
      this.errors.show("Export failed", [(err as Error).message]);
    }
  }

  setStyle(style: MapStyle): void {
    this.style = style;
    this.renderer.setStyle(style);
    for (const [id, button] of this.styleButtons) button.setAttribute("aria-checked", String(id === style.id));
    this.legend.show(style, this.world?.seaLevel ?? defaultSettings().seaLevel);
  }

  private useWorld(result: WorldPayload, detail: string): void {
    this.world = result.world;
    this.renderer.setWorld(result.world, result.polygons, result.buffers, result.coastlines);
    this.renderer.setLayer(this.layer);
    this.progress.finish(result.timings, result.totalMs, detail);
    this.setBusy(false);
    this.showCell(null);
    this.showHover(null);
    this.legend.show(this.style, result.world.seaLevel);
  }

  private handleFailure(err: unknown, title: string): void {
    /** A newer request took over, so there is nothing to report. */
    if (err instanceof CancelledError) return;
    this.setBusy(false);
    const problems = err instanceof TaskError ? err.problems : [err instanceof Error ? err.message : String(err)];
    this.progress.fail(title);
    this.errors.show(title, problems);
  }

  private setBusy(busy: boolean): void {
    this.busy.hidden = !busy;
    document.body.classList.toggle("is-busy", busy);
  }

  private showCell(id: number | null): void {
    if (this.renderer.selectedCell !== id) this.renderer.setSelected(id);
    this.cellPanel.show(this.world, id, this.layer);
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

  private buildStyleButtons(): void {
    const container = byId("view-modes");
    for (const style of this.parts.styles.list()) {
      const button = el("button", {
        text: style.label,
        title: `${style.label} (${style.key})`,
        attrs: { type: "button", role: "radio", "aria-checked": "false" },
      });
      button.addEventListener("click", () => this.setStyle(style));
      this.styleButtons.set(style.id, button);
      container.append(button);
    }
  }

  private bindControls(): void {
    byId("new-map").addEventListener("click", () => void this.generate());
    byId("random-seed").addEventListener("click", () => void this.randomSeed());
    byId("reset-all").addEventListener("click", () => {
      this.settingsForm.resetAll();
      this.errors.clear();
    });
    byId("fit").addEventListener("click", () => this.renderer.fit());
    byId("save").addEventListener("click", () => this.save());
    byId("load").addEventListener("click", () => this.fileInput.click());
    byId("export").addEventListener("click", () => void this.exportPng());
    this.fileInput.addEventListener("change", () => {
      const file = this.fileInput.files?.[0];
      this.fileInput.value = "";
      if (file) void this.openFile(file);
    });
    this.seedInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") void this.generate();
    });
    this.bordersBox.addEventListener("change", () => this.renderer.setBordersVisible(this.bordersBox.checked));
    this.labelsBox.addEventListener("change", () => this.renderer.setLabelsVisible(this.labelsBox.checked));
  }

  private bindShortcuts(): void {
    const toggle = (box: HTMLInputElement) => {
      box.checked = !box.checked;
      box.dispatchEvent(new Event("change"));
    };
    const help = byId<HTMLDialogElement>("help");
    this.shortcuts.add(
      {
        keys: "N",
        label: "New map with the current seed and settings",
        match: plainKey("n"),
        run: () => void this.generate(),
      },
      { keys: "R", label: "Random seed and new map", match: plainKey("r"), run: () => void this.randomSeed() },
      { keys: "F", label: "Fit map to screen", match: plainKey("f"), run: () => this.renderer.fit() },
      ...this.parts.styles.list().map((style) => ({
        keys: style.key,
        label: `${style.label} style`,
        match: plainKey(style.key),
        run: () => this.setStyle(style),
      })),
      { keys: "B", label: "Show or hide cell borders", match: plainKey("b"), run: () => toggle(this.bordersBox) },
      { keys: "L", label: "Show or hide labels", match: plainKey("l"), run: () => toggle(this.labelsBox) },
      {
        keys: "+ / −",
        label: "Zoom in or out",
        match: (e) => ["+", "="].includes(e.key),
        run: () => this.renderer.zoomBy(1.25),
      },
      { keys: "", label: "Zoom out", match: (e) => ["-", "_"].includes(e.key), run: () => this.renderer.zoomBy(0.8) },
      { keys: "E", label: "Export the view as PNG", match: plainKey("e"), run: () => void this.exportPng() },
      { keys: "Ctrl+S", label: "Save the world", match: ctrlKey("s"), run: () => this.save() },
      { keys: "Ctrl+O", label: "Open a saved world", match: ctrlKey("o"), run: () => this.fileInput.click() },
      { keys: "Esc", label: "Clear the selection", match: (e) => e.key === "Escape", run: () => this.showCell(null) },
      {
        keys: "?",
        label: "Show this list",
        match: (e) => e.key === "?",
        run: () => (help.open ? help.close() : help.showModal()),
      },
    );
    this.shortcuts.renderHelp(byId("help-list"));
  }
}
