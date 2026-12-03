// A tiny helper for building HTML without a framework.

type Child = Node | string | null | undefined | false;

export interface Attrs {
  class?: string;
  html?: string;
  text?: string;
  style?: string;
  title?: string;
  disabled?: boolean;
  onclick?: (e: Event) => void;
  [key: string]: unknown;
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") el.className = String(v);
      else if (k === "html") el.innerHTML = String(v);
      else if (k === "text") el.textContent = String(v);
      else if (k === "onclick") el.addEventListener("click", v as EventListener);
      else if (k === "disabled") (el as unknown as HTMLButtonElement).disabled = true;
      else el.setAttribute(k, String(v));
    }
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c);
  }
  return el;
}

/** A span holding inline SVG. */
export function icon(svg: string, cls = ""): HTMLSpanElement {
  const s = document.createElement("span");
  if (cls) s.className = cls;
  s.style.display = "contents";
  s.innerHTML = svg;
  return s;
}

let toastTimer = 0;

/** Shows a short message: at the bottom in menus, at the top during play so it never covers the boxes. */
export function toast(text: string, ms = 3600, top = false): void {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = text;
  el.classList.toggle("top", top);
  el.classList.add("on");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove("on"), ms);
}

export function hideToast(): void {
  const el = document.getElementById("toast");
  if (el) el.classList.remove("on");
  window.clearTimeout(toastTimer);
}
