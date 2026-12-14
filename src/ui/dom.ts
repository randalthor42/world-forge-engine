/** Small DOM helpers. Text always goes in through textContent, never as HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<{ className: string; text: string; title: string; attrs: Record<string, string> }> = {},
  children: Array<Node | string> = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.className) node.className = props.className;
  if (props.text !== undefined) node.textContent = props.text;
  if (props.title) node.title = props.title;
  for (const [k, v] of Object.entries(props.attrs ?? {})) node.setAttribute(k, v);
  node.append(...children);
  return node;
}

export function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

/** Hands a file the app made to the user. */
export interface Downloader {
  save(blob: Blob, filename: string): void;
}

/** Saves files the app creates (worlds, images) through the browser's download. */
export class FileDownloader implements Downloader {
  save(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = el("a", { attrs: { href: url, download: filename } });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** A file name made only of letters, digits, dots, dashes and underscores. */
  static safeName(name: string): string {
    return name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "world";
  }
}
