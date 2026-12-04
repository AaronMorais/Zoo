// Counts what happens in the game: who opens it, on what, and how their games go.
//
// It sends short notes to a counter at junglebox.aaronmorais.com/api/e (see
// web/stats/). A note says what happened, never who did it. There is no account,
// no cookie, and nothing is kept on the device to tell one player from another.
// The counter looks up roughly where the request came from and does not keep
// its address.
//
// Nothing is sent from a test, a demo or a development copy.

export type Detail = Record<string, string | number | boolean>;

interface Note {
  /** What happened. */
  n: string;
  /** Seconds into this opening of the game. */
  t: number;
  d?: Detail;
}

const COUNTER = "https://junglebox.aaronmorais.com/api/e";
/** Switches in the address that mean this is not a person playing. */
const NOT_A_PLAYER = ["quiet", "demo", "attract", "lab", "screen", "probe", "still"];

export class Stats {
  private queue: Note[] = [];
  private began = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** When the waiting notes are due to be sent, on the clock. */
  private due = 0;
  private on = false;
  /** Sent along with every batch: the same for the whole opening. */
  private readonly about: Record<string, string> = {};
  private errors = 0;

  /**
   * @param send Hands a batch to the counter. Left out, it goes by beacon, which still arrives if the page is closing.
   * @param clock Seconds, from any fixed start.
   */
  constructor(
    private readonly send: (body: string) => void = post,
    private readonly clock: () => number = () => performance.now() / 1000,
  ) {}

  /** Call once, first. `platform` is site, web, ios or android. Notes made before this are lost. */
  start(platform: string, build: string, params: URLSearchParams, where: { protocol: string; hostname: string }): void {
    const local = where.protocol === "file:" || /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(where.hostname) || where.hostname.endsWith(".local");
    this.on = !local && !NOT_A_PLAYER.some((k) => params.has(k));
    this.began = this.clock();
    this.about.p = platform;
    this.about.b = build;
    this.about.s = Math.random().toString(36).slice(2, 10);
  }

  /** Something about this opening that goes with every note: lang, scr, in (the pointer), ref. */
  set(key: "lang" | "scr" | "in" | "ref", value: string): void {
    if (value) this.about[key] = value;
  }

  note(name: string, detail?: Detail, soon = false): void {
    if (!this.on) return;
    this.queue.push({ n: name, t: Math.round(this.clock() - this.began), d: detail });
    if (this.queue.length >= 20) return this.flush();
    // The ones worth having at once go within a second or two. The rest wait to share a trip.
    const due = this.clock() + (soon ? 1.5 : 12);
    if (this.timer !== null && due >= this.due) return;
    if (this.timer !== null) clearTimeout(this.timer);
    this.due = due;
    this.timer = setTimeout(() => this.flush(), (due - this.clock()) * 1000);
  }

  /** A script error. A few of these say enough, so the rest of a noisy session is dropped. */
  error(message: string, at: string): void {
    if (this.errors++ < 5) this.note("error", { msg: message.slice(0, 160), at: at.slice(0, 80) }, true);
  }

  /** Sends what is waiting. Called by itself after a pause, and when the page is hidden or closed. */
  flush(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (!this.on || this.queue.length === 0) return;
    const body = JSON.stringify({ ...this.about, e: this.queue });
    this.queue = [];
    try {
      this.send(body);
    } catch {
      // No network, or a browser that will not send. The game does not depend on it.
    }
  }
}

function post(body: string): void {
  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function" && navigator.sendBeacon(COUNTER, body)) return;
  void fetch(COUNTER, { method: "POST", body, keepalive: true, mode: "no-cors" }).catch(() => {});
}

/** The one counter the game and the front page share. */
export const stats = new Stats();

/** Fills in what the browser can say about itself, and sends what is waiting whenever the page goes out of sight. */
export function watchPage(s: Stats): void {
  s.set("lang", navigator.language || "");
  s.set("scr", `${window.innerWidth}x${window.innerHeight}@${Math.round((window.devicePixelRatio || 1) * 100) / 100}`);
  s.set("in", window.matchMedia?.("(pointer: coarse)").matches ? "touch" : "mouse");
  try {
    if (document.referrer) {
      const from = new URL(document.referrer).hostname;
      if (from && from !== location.hostname) s.set("ref", from);
    }
  } catch {
    // A referrer that is not an address. Leave it out.
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") s.flush();
  });
  window.addEventListener("pagehide", () => s.flush());
  window.addEventListener("error", (e) => s.error(e.message || "error", `${(e.filename || "").split("/").pop() ?? ""}:${e.lineno || 0}`));
  window.addEventListener("unhandledrejection", (e) => s.error(String((e.reason && e.reason.message) || e.reason || "rejection"), "promise"));
}
