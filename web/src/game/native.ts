// The bridge to the iOS shell. In a browser every call falls back to
// something sensible, so the rest of the game never has to ask where it runs.

export type Haptic = "light" | "medium" | "heavy" | "rigid" | "success" | "warning" | "error";

interface Shell {
  postMessage(message: unknown): void;
}

declare global {
  interface Window {
    webkit?: { messageHandlers?: { junglebox?: Shell } };
    /** Save data handed over by the iOS shell before the game starts. */
    __JB_SAVE?: string;
    /** Set by the iOS shell so the game knows it is inside the app. */
    __JB_APP?: { version?: string };
  }
}

const shell: Shell | undefined = typeof window !== "undefined" ? window.webkit?.messageHandlers?.junglebox : undefined;
const SAVE_KEY = "junglebox.save.v1";

const VIBRATE: Record<Haptic, number | number[]> = {
  light: 8,
  medium: 14,
  heavy: 24,
  rigid: 10,
  success: [12, 40, 18],
  warning: [20, 50, 20],
  error: [30, 40, 30, 40, 30],
};

export const native = {
  /** True inside the iOS app. */
  isApp: !!shell,
  hapticsOn: true,
  /** Browsers refuse to vibrate until the player has touched the page. */
  touched: false,

  haptic(kind: Haptic): void {
    if (!this.hapticsOn) return;
    if (shell) {
      shell.postMessage({ type: "haptic", kind });
    } else if (this.touched && typeof navigator !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate(VIBRATE[kind]);
      } catch {
        // Some browsers refuse to vibrate before the first tap. Nothing to do.
      }
    }
  },

  load(): string | null {
    if (typeof window !== "undefined" && typeof window.__JB_SAVE === "string" && window.__JB_SAVE.length > 2) {
      return window.__JB_SAVE;
    }
    try {
      return localStorage.getItem(SAVE_KEY);
    } catch {
      return null;
    }
  },

  save(json: string): void {
    try {
      localStorage.setItem(SAVE_KEY, json);
    } catch {
      // Private browsing can refuse storage. The game still works for the session.
    }
    if (shell) shell.postMessage({ type: "save", json });
  },

  /** Tells the shell the first frame is on screen, so it can lift its launch cover. */
  ready(): void {
    if (shell) shell.postMessage({ type: "ready" });
  },

  openUrl(url: string): void {
    if (shell) shell.postMessage({ type: "open", url });
    else window.open(url, "_blank", "noopener");
  },
};
