export interface Shortcut {
  keys: string;
  label: string;
  /** Matches a keydown event. */
  match: (e: KeyboardEvent) => boolean;
  run: () => void;
}

const plain = (key: string) => (e: KeyboardEvent) =>
  !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === key;
const withCtrl = (key: string) => (e: KeyboardEvent) =>
  (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === key;

export const keys = { plain, withCtrl };

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLInputElement && !["checkbox", "radio", "range", "button"].includes(target.type);
}

/** Global shortcuts. Plain keys are ignored while typing in a text box; Ctrl/Cmd ones always work. */
export function bindShortcuts(shortcuts: Shortcut[]): void {
  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    const typing = isTyping(e.target);
    for (const s of shortcuts) {
      if (!s.match(e)) continue;
      const usesModifier = e.ctrlKey || e.metaKey;
      if (typing && !usesModifier && e.key !== "Escape") return;
      e.preventDefault();
      s.run();
      return;
    }
  });
}
