import { SETTINGS, SETTING_KEYS, type SettingSpec } from "../world/settings";
import type { WorldSettings } from "../world/types";
import { el } from "./dom";

interface Row {
  range: HTMLInputElement;
  number: HTMLInputElement;
  error: HTMLElement;
}

/**
 * One row per setting: a slider, an exact number box and a reset button.
 * Typed values are not clamped; out-of-range values are shown as errors and
 * rejected when a map is generated.
 */
export class SettingsForm {
  private readonly rows = new Map<keyof WorldSettings, Row>();

  constructor(
    container: HTMLElement,
    private readonly onChange: () => void,
  ) {
    for (const key of SETTING_KEYS) container.append(this.buildRow(key, SETTINGS[key]));
  }

  private buildRow(key: keyof WorldSettings, spec: SettingSpec): HTMLElement {
    const id = `setting-${key}`;
    const range = el("input", {
      attrs: {
        type: "range",
        min: String(spec.min),
        max: String(spec.max),
        step: String(spec.step),
        "aria-label": spec.label,
      },
    });
    const number = el("input", {
      className: "num",
      attrs: { id, type: "number", min: String(spec.min), max: String(spec.max), step: String(spec.step) },
    });
    const reset = el("button", {
      text: "↺",
      className: "icon",
      title: `Reset to ${spec.default}`,
      attrs: { type: "button" },
    });
    const error = el("p", { className: "field-error", attrs: { "aria-live": "polite" } });
    const row: Row = { range, number, error };
    this.rows.set(key, row);

    range.addEventListener("input", () => {
      number.value = range.value;
      this.check(key);
      this.onChange();
    });
    number.addEventListener("input", () => {
      if (number.value !== "" && Number.isFinite(Number(number.value))) range.value = number.value;
      this.check(key);
      this.onChange();
    });
    reset.addEventListener("click", () => {
      this.setValue(key, spec.default);
      this.onChange();
    });

    return el("div", { className: "setting", title: spec.help }, [
      el("label", { text: spec.label, attrs: { for: id } }),
      el("div", { className: "setting-inputs" }, [range, number, reset]),
      error,
    ]);
  }

  private check(key: keyof WorldSettings): void {
    const row = this.rows.get(key)!;
    const spec = SETTINGS[key];
    const value = Number(row.number.value);
    let message = "";
    if (row.number.value.trim() === "" || !Number.isFinite(value)) message = "Enter a number";
    else if (value < spec.min || value > spec.max) message = `Must be between ${spec.min} and ${spec.max}`;
    else if (spec.integer && !Number.isInteger(value)) message = "Must be a whole number";
    row.error.textContent = message;
    row.number.setAttribute("aria-invalid", message ? "true" : "false");
  }

  setValue(key: keyof WorldSettings, value: number): void {
    const row = this.rows.get(key)!;
    row.range.value = String(value);
    row.number.value = String(value);
    this.check(key);
  }

  setAll(settings: WorldSettings): void {
    for (const key of SETTING_KEYS) this.setValue(key, settings[key]);
  }

  resetAll(): void {
    for (const key of SETTING_KEYS) this.setValue(key, SETTINGS[key].default);
  }

  /** Raw values as typed; validation happens where they are used. */
  read(): Record<keyof WorldSettings, number> {
    const out = {} as Record<keyof WorldSettings, number>;
    for (const key of SETTING_KEYS) {
      const raw = this.rows.get(key)!.number.value;
      out[key] = raw.trim() === "" ? Number.NaN : Number(raw);
    }
    return out;
  }
}
