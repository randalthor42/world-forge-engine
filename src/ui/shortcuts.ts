import { el } from "./dom";

export interface Shortcut {
  /** How the keys are shown in the help list; empty to leave the shortcut out of the list. */
  keys: string;
  label: string;
  match: (e: KeyboardEvent) => boolean;
  run: () => void;
}

/** Matches a key pressed with no Ctrl, Cmd or Alt. */
export function plainKey(key: string): (e: KeyboardEvent) => boolean {
  return (e) => !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === key;
}

/** Matches a key pressed with Ctrl (or Cmd on macOS). */
export function ctrlKey(key: string): (e: KeyboardEvent) => boolean {
  return (e) => (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === key;
}

/**
 * Global keyboard shortcuts. Plain keys are ignored while typing in a text box;
 * Ctrl/Cmd shortcuts and Escape always work.
 */
export class ShortcutManager {
  private readonly shortcuts: Shortcut[] = [];

  constructor(target: Window = window) {
    target.addEventListener("keydown", (e) => this.handle(e));
  }

  add(...shortcuts: Shortcut[]): this {
    this.shortcuts.push(...shortcuts);
    return this;
  }

  /** Fill a definition list with the shortcuts that have keys to show. */
  renderHelp(list: HTMLElement): void {
    list.replaceChildren();
    for (const s of this.shortcuts) {
      if (s.keys) list.append(el("dt", {}, [el("kbd", { text: s.keys })]), el("dd", { text: s.label }));
    }
  }

  private handle(e: KeyboardEvent): void {
    if (e.repeat) return;
    const typing = ShortcutManager.isTyping(e.target);
    for (const s of this.shortcuts) {
      if (!s.match(e)) continue;
      if (typing && !(e.ctrlKey || e.metaKey) && e.key !== "Escape") return;
      e.preventDefault();
      s.run();
      return;
    }
  }

  private static isTyping(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
    return target instanceof HTMLInputElement && !["checkbox", "radio", "range", "button"].includes(target.type);
  }
}
