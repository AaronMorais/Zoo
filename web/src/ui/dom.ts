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
      else if (k === "onclick") onTap(el, v as (e: Event) => void);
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

let lastPress = -1e9;

/**
 * Runs `fn` when the element is pressed.
 *
 * It listens to the raw touch, not to "click". iPhone browsers hold a click
 * back when the page changes at the moment of the tap (they take the tap for a
 * hover), and a game changes all the time. Click is kept for keyboards and
 * screen readers, and ignored when it only echoes a touch that already counted.
 */
export function onTap(el: HTMLElement, fn: (e: Event) => void): void {
  let down = -1;
  const off = () => el.classList.remove("down");
  el.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((el as HTMLButtonElement).disabled) return;
    down = e.pointerId;
    el.classList.add("down");
  });
  el.addEventListener("pointerup", (e) => {
    off();
    if (e.pointerId !== down) return;
    down = -1;
    // A finger slides a little as it lifts. Still on the button, give or take, counts.
    const r = el.getBoundingClientRect();
    const slop = 14;
    if (e.clientX < r.left - slop || e.clientX > r.right + slop || e.clientY < r.top - slop || e.clientY > r.bottom + slop) return;
    lastPress = performance.now();
    fn(e);
  });
  el.addEventListener("pointercancel", () => {
    down = -1;
    off();
  });
  el.addEventListener("pointerleave", off);
  el.addEventListener("click", (e) => {
    // A click that follows a touch or mouse press is that same press again.
    // A click from the keyboard (detail 0) is its own thing.
    if ((e as MouseEvent).detail > 0 && performance.now() - lastPress < 800) return;
    if ((el as HTMLButtonElement).disabled) return;
    fn(e);
  });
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
