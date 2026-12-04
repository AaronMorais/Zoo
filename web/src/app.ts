// The app around the game: boot, the main loop, input, and every screen.

import { Bot, BOT_SKILLS } from "./core/bot";
import { DEPOTS, DEPOT_ORDER, DepotId, GOLD_POWER, POWER_INFO, RIDER_INFO, SPECIES, TUNING } from "./core/defs";
import {
  HATS,
  MAX_RANK,
  Mission,
  Profile,
  RunSummary,
  Settings,
  Unlock,
  applyRun,
  depotUnlocked,
  fmt,
  hatUnlocked,
  loadProfile,
  missionText,
  newProfile,
  nextUnlock,
  rankForXp,
} from "./core/profile";
import { Glide, Pace } from "./core/glide";
import { GameEvent, GameSim } from "./core/sim";
import { ICON, logoSvg, portrait } from "./art/ui";
import { boxOpenSvg, heartSvg } from "./art/props";
import { GameAudio } from "./game/audio";
import { DragRecorder } from "./game/dragrec";
import { native } from "./game/native";
import { stats, watchPage } from "./game/stats";
import { SpriteBank } from "./game/sprites";
import { GameView, Insets } from "./game/view";
import { h, hideToast, onTap as press, toast } from "./ui/dom";

const STEP = 1 / 120;
type Mode = "boot" | "menu" | "play" | "paused" | "ending" | "results";

export class App {
  profile: Profile = newProfile();
  readonly audio = new GameAudio();
  readonly sprites = new SpriteBank();
  readonly view: GameView;
  sim: GameSim | null = null;
  mode: Mode = "boot";

  private ui: HTMLElement;
  private canvas: HTMLCanvasElement;
  private bot: Bot | null = null;
  private last = 0;
  private acc = 0;
  private needsDraw = true;
  /** Fingers and mice on the stage, by pointer id. */
  private fingers = new Map<number, Glide>();
  /** What has been learned about how each kind of pointer reports. See core/glide.ts. */
  private paces: Record<string, Pace> = { mouse: new Pace(), touch: new Pace(), pen: new Pace() };
  /** With ?rec=1: a record of how each carry went, for tuning on a real machine. See game/dragrec.ts. */
  rec: { summary(): Record<string, unknown>; clear(): void } | null = null;
  private dragRec: DragRecorder | null = null;
  /** The kind of pointer that last touched the stage. */
  private pointer = "touch";
  /** The last menu screen counted, so that a screen redrawing itself is not counted twice. */
  private lastSeen = "";
  /** How the frames of this run went, for the note sent when it ends. */
  private pace = { frames: 0, seconds: 0, slow: 0 };
  /** True while the title screen is the one showing. */
  private atHome = false;
  private layoutQueued = false;
  private fast = 0;
  private cursor = "";
  private depot: DepotId = "classic";
  private endTimer = 0;
  private slow = 0;
  private frames = 0;
  private howPage = 0;
  private beatBest = false;
  /** For screenshots: hold the picture still once a demo run reaches this many seconds. */
  private stopAt = 0;
  /** For screenshots: when to pick an animal up, so one is in the air in the still. */
  private carryAt = 0;
  private params = new URLSearchParams(typeof location !== "undefined" ? location.search : "");

  constructor() {
    this.ui = document.getElementById("ui")!;
    this.canvas = document.getElementById("game") as HTMLCanvasElement;
    this.view = new GameView(this.canvas, this.sprites, this.audio);
  }

  // ---- Boot ----------------------------------------------------------------

  async boot(): Promise<void> {
    this.profile = loadProfile(native.load());
    // For screenshots and testing: ?xp=5000&hat=crown
    if (this.params.has("xp")) this.profile.xp = Number(this.params.get("xp")) || 0;
    if (this.params.has("hat")) this.profile.hat = this.params.get("hat") || "none";
    this.depot = this.profile.depot;
    this.applySettings();
    this.audio.init();
    this.bindInput();
    // Who is playing, on what. See game/stats.ts for what that does and does not mean.
    const platform = native.isApp ? "ios" : location.hostname === "appassets.androidplatform.net" ? "android" : "web";
    stats.start(platform, document.documentElement.dataset.build ?? "", this.params, location);
    watchPage(stats);
    stats.note(
      "open",
      {
        runs: this.profile.totals.runs,
        rank: rankForXp(this.profile.xp).rank,
        best: Math.max(0, ...Object.values(this.profile.best).map((b) => b ?? 0)),
        hat: this.profile.hat,
        app: window.__JB_APP?.version ?? "",
        installed: window.matchMedia?.("(display-mode: standalone)").matches === true,
        robot: navigator.webdriver === true,
      },
      true,
    );
    // Phone browsers resize the page as their toolbars come and go, and do not
    // always say so the same way. Listen to all of it, lay out once per frame.
    const relayout = () => this.queueLayout();
    window.addEventListener("resize", relayout);
    window.addEventListener("orientationchange", () => window.setTimeout(relayout, 250));
    window.visualViewport?.addEventListener("resize", relayout);
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(relayout).observe(this.canvas);
    window.setInterval(() => {
      if (this.insetsGrew()) relayout();
    }, 500);
    document.addEventListener("visibilitychange", () => {
      const visible = document.visibilityState === "visible";
      if (!visible && this.mode === "play") this.pause();
      this.audio.setActive(visible);
      this.last = 0;
    });
    window.addEventListener("pagehide", () => this.save());

    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    const fontJobs: Promise<unknown>[] = fonts
      ? [fonts.load('700 20px "Fredoka"'), fonts.load('600 20px "Fredoka"'), fonts.load('500 20px "Fredoka"'), fonts.load('400 20px "Rye"')]
      : [];
    const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
    await Promise.race([Promise.all([this.layout(), ...fontJobs]).catch(() => undefined), wait(4000)]);

    this.showHome();
    requestAnimationFrame((t) => this.frame(t));

    // The TapA Studios splash stays up for a beat, the way it did in 2012. Inside
    // the app the native side shows the same picture and decides when it fades.
    const splash = document.getElementById("boot");
    const skip = native.isApp || this.params.has("demo") || this.params.has("screen") || this.params.has("nosplash") || this.params.has("attract") || this.params.has("lab");
    const hold = skip ? 0 : Math.max(0, 1600 - performance.now());
    window.setTimeout(() => {
      if (native.isApp) splash?.remove();
      else {
        splash?.classList.add("gone");
        window.setTimeout(() => splash?.remove(), 600);
      }
      native.ready();
    }, hold);

    // Switches for the automated playtests and screenshots. Players never see these.
    if (this.params.has("rec")) {
      const rec = (this.dragRec = new DragRecorder());
      this.rec = { summary: () => rec.summary(this.paces), clear: () => rec.clear() };
      // One button, so that handing a recording over needs no console.
      const copy = h("button", { id: "rec-copy" }, "Copy drag recording");
      copy.addEventListener("click", () => {
        const text = JSON.stringify(rec.summary(this.paces));
        const done = () => toast("Copied. Paste it to Claude.", 2600);
        const byHand = () => {
          const box = h("textarea", {}) as HTMLTextAreaElement;
          box.value = text;
          document.body.append(box);
          box.select();
          document.execCommand("copy");
          box.remove();
          done();
        };
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, byHand);
        else byHand();
      });
      document.body.append(copy);
    }
    if (this.params.has("still")) document.documentElement.classList.add("still");
    if (this.params.has("probe")) this.startProbe();
    const demo = this.params.get("demo");
    const screen = this.params.get("screen");
    if (this.params.has("lab")) this.startLab();
    else if (this.params.has("attract")) this.startAttract();
    else if (demo) this.startGame((this.params.get("depot") as DepotId) || this.depot, demo);
    else if (screen === "missions") this.showMissions();
    else if (screen === "hats") this.showHats();
    else if (screen === "settings") this.showSettings();
    else if (screen === "howto") this.showHowTo(Number(this.params.get("page")) || 0);
  }

  private safe: Insets = { l: 0, t: 0, r: 0, b: 0 };
  private safeWide = true;

  /**
   * The parts of the screen to keep clear of (camera, rounded corners, home bar).
   *
   * Phones do not report these steadily. They can read small for a moment at
   * launch, and shrink when the home bar hides itself, and every change would
   * make the whole picture jump. So within one orientation the margins only
   * ever grow, and both sides get the wider of the two.
   */
  private insets(): Insets {
    const px = (v: string) => parseFloat(v) || 0;
    const probe = document.getElementById("safe-probe");
    const cs = probe ? getComputedStyle(probe) : null;
    // The Android shell reports the camera cut-out itself, through window.__jbInsets.
    const host = (window as unknown as { __jbInsets?: Partial<Insets> }).__jbInsets ?? {};
    const now: Insets = {
      l: Math.max(cs ? px(cs.paddingLeft) : 0, host.l ?? 0),
      t: Math.max(cs ? px(cs.paddingTop) : 0, host.t ?? 0),
      r: Math.max(cs ? px(cs.paddingRight) : 0, host.r ?? 0),
      b: Math.max(cs ? px(cs.paddingBottom) : 0, host.b ?? 0),
    };
    const wide = window.innerWidth >= window.innerHeight;
    if (wide !== this.safeWide) {
      this.safeWide = wide;
      this.safe = { l: 0, t: 0, r: 0, b: 0 };
    }
    const s = this.safe;
    s.l = Math.max(s.l, now.l);
    s.t = Math.max(s.t, now.t);
    s.r = Math.max(s.r, now.r);
    s.b = Math.max(s.b, now.b);
    if (wide) s.l = s.r = Math.max(s.l, s.r);
    return { l: s.l, t: s.t, r: s.r, b: s.b };
  }

  /** True if the safe areas have grown since the last layout. They can change without the window resizing. */
  private insetsGrew(): boolean {
    const before = this.safe.l + this.safe.t + this.safe.r + this.safe.b;
    const now = this.insets();
    return now.l + now.t + now.r + now.b > before + 0.5;
  }

  private queueLayout(): void {
    if (this.layoutQueued) return;
    this.layoutQueued = true;
    requestAnimationFrame(() => {
      this.layoutQueued = false;
      void this.layout();
    });
  }

  private layout(): Promise<void> {
    // Measure the canvas itself, not the window: the two can disagree while a
    // phone browser is moving its toolbars, and touches are mapped through this.
    const box = this.canvas.getBoundingClientRect();
    const w = box.width || window.innerWidth;
    const h = box.height || window.innerHeight;
    const root = document.documentElement.style;
    root.setProperty("--vh", `${h / 100}px`);
    const safe = this.insets();
    // The menus use the same steadied margins as the game.
    root.setProperty("--sl", `${safe.l}px`);
    root.setProperty("--st", `${safe.t}px`);
    root.setProperty("--sr", `${safe.r}px`);
    root.setProperty("--sb", `${safe.b}px`);
    const job = this.view.resize(w, h, safe);
    this.view.pageX = box.left;
    this.view.pageY = box.top;
    root.setProperty("--stage-x", `${this.view.ox}px`);
    root.setProperty("--stage-y", `${this.view.oy}px`);
    root.setProperty("--ss", `${this.view.scale}px`);
    // Resizing a canvas wipes it. Paint again right away so no blank frame is ever shown.
    if (this.sim) this.view.draw();
    return job;
  }

  save(): void {
    this.profile.depot = this.depot;
    native.save(JSON.stringify(this.profile));
  }

  private applySettings(): void {
    const attract = this.params.has("attract");
    this.audio.musicOn = this.profile.settings.music && !attract;
    this.audio.sfxOn = this.profile.settings.sfx && !attract;
    native.hapticsOn = this.profile.settings.haptics && !attract;
  }

  /**
   * The show reel on the website's front page: the game plays itself, silently,
   * a little of each level, for ever.
   */
  private attractStep = 0;
  private startAttract(): void {
    const reel: [DepotId, number, number][] = [
      ["classic", 2, 118],
      ["twin", 3, 84],
      ["bend", 2, 150],
      ["classic", 8, 150],
      ["twin", 1, 120],
      ["bend", 1, 96],
    ];
    const next = () => {
      const [depot, seed, ff] = reel[this.attractStep++ % reel.length];
      this.params.set("seed", String(seed));
      this.params.set("ff", String(ff));
      this.canvas.style.opacity = "0";
      window.setTimeout(() => {
        this.startGame(depot, "show");
        this.canvas.style.opacity = "1";
      }, 260);
    };
    this.canvas.style.transition = "opacity .25s";
    next();
    window.setInterval(next, 21000);
  }

  private setSetting(key: keyof Settings, value: boolean): void {
    this.profile.settings[key] = value;
    this.applySettings();
    if (key === "music") this.audio.setMusicOn(value);
    this.save();
  }

  private click(): void {
    this.audio.unlock();
    this.audio.sfx("tick");
    native.haptic("light");
  }

  // ---- Input -----------------------------------------------------------------

  private bindInput(): void {
    const c = this.canvas;
    const playing = () => this.mode === "play" && this.sim !== null && this.bot === null;
    // Each finger (or mouse) on the stage. Its animal follows a smoothed copy of
    // it, moved once a frame in frame(). A finger lifts where it last really
    // was, because some browsers report odd coordinates on the lift itself.
    const fingers = this.fingers;
    const setCursor = (name: string) => {
      if (name === this.cursor) return;
      this.cursor = name;
      c.style.cursor = name;
    };
    c.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      this.audio.unlock();
      if (!playing() || !this.sim) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        // Capture is a nicety. Dragging still works without it.
      }
      const p = this.view.toStage(e.clientX, e.clientY);
      this.pointer = e.pointerType in this.paces ? e.pointerType : "touch";
      stats.set("in", this.pointer);
      fingers.set(e.pointerId, new Glide(p.x, p.y, this.paces[e.pointerType] ?? this.paces.touch));
      // A fingertip hides what it touches, so the animal rides above it. A mouse
      // pointer hides nothing, so the animal sits right on it.
      const lift = e.pointerType === "mouse" ? 0 : e.pointerType === "pen" ? 14 : TUNING.liftY;
      const did = this.sim.touchDown(e.pointerId, p, lift);
      if (e.pointerType === "mouse") setCursor(did === "grab" ? "none" : "");
    });
    c.addEventListener("pointermove", (e) => {
      if (!playing() || !this.sim) {
        setCursor("");
        return;
      }
      e.preventDefault();
      const p = this.view.toStage(e.clientX, e.clientY);
      const finger = fingers.get(e.pointerId);
      if (!finger) {
        // A mouse just looking around: show what a click here would do.
        if (e.pointerType === "mouse") {
          const what = this.sim.peek(p);
          setCursor(what === "grab" ? "grab" : what === "ship" ? "pointer" : "");
        }
        return;
      }
      // Only note where it is. frame() moves the animal, once per frame. Browsers
      // that bundle several reports into one event hand over each of them.
      this.dragRec?.report();
      const bundle = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
      if (bundle.length > 1) {
        for (const part of bundle) {
          const q = this.view.toStage(part.clientX, part.clientY);
          finger.aim(q.x, q.y, part.timeStamp);
          this.dragRec?.move(e.pointerId, q.x, q.y, part.timeStamp, part === bundle[0]);
        }
      } else {
        finger.aim(p.x, p.y, e.timeStamp);
        this.dragRec?.move(e.pointerId, p.x, p.y, e.timeStamp, true);
      }
    });
    if (this.params.has("rec") && "onpointerrawupdate" in window) {
      // Only listened to while recording, to learn whether these would make a better source.
      c.addEventListener("pointerrawupdate", (raw) => {
        const e = raw as PointerEvent;
        if (!fingers.has(e.pointerId)) return;
        const bundle = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        for (const part of bundle.length > 1 ? bundle : [e]) {
          const q = this.view.toStage(part.clientX, part.clientY);
          this.dragRec?.raw(e.pointerId, q.x, q.y, part.timeStamp);
        }
      });
    }
    const up = (e: PointerEvent) => {
      const finger = fingers.get(e.pointerId);
      fingers.delete(e.pointerId);
      if (e.pointerType === "mouse") setCursor("");
      if (!this.sim) return;
      if (e.type === "pointercancel") this.sim.touchCancel(e.pointerId);
      else this.sim.touchUp(e.pointerId, finger ? finger.real : this.view.toStage(e.clientX, e.clientY));
    };
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", up);
    for (const type of ["contextmenu", "gesturestart", "gesturechange", "gestureend", "dblclick", "selectstart"]) {
      document.addEventListener(type, (e) => e.preventDefault());
    }
    document.addEventListener("touchmove", (e) => {
      const t = e.target as HTMLElement | null;
      if (!t || !t.closest(".scroll")) e.preventDefault();
    }, { passive: false });
    document.addEventListener(
      "pointerdown",
      () => {
        native.touched = true;
        this.audio.unlock();
      },
      { capture: true },
    );
    document.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      if (e.key === "Escape" || e.key === "p" || e.key === "P") {
        if (this.mode === "play") this.pause();
        else if (this.mode === "paused") this.resume();
      } else if (e.key === " " || e.key === "Enter") {
        // On a keyboard, the big button on screen is the one Space and Enter press.
        const focused = document.activeElement;
        if (focused instanceof HTMLButtonElement && focused.isConnected) return;
        if (this.mode === "play") this.pause();
        else if (this.mode === "paused") this.resume();
        else {
          const main = this.ui.querySelector<HTMLButtonElement>("[data-main]");
          if (main && !main.disabled) {
            e.preventDefault();
            main.click();
          }
        }
      }
    });
  }

  // ---- Main loop ---------------------------------------------------------------

  private frame(now: number): void {
    requestAnimationFrame((t) => this.frame(t));
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    const dt = Math.min(raw, 0.1);
    const sim = this.sim;

    const still = sim !== null && this.stopAt > 0 && sim.time >= this.stopAt;
    const running = sim !== null && !still && (this.mode === "play" || this.mode === "ending");
    if (sim && running && this.fingers.size > 0) {
      // Carried animals move here, once a frame, so that they keep moving on
      // frames where the pointer did not report. See core/glide.ts.
      const ms = Math.min(raw * 1000, 50);
      for (const [id, finger] of this.fingers) {
        finger.step(now, ms);
        sim.touchMove(id, finger);
      }
    }
    if (this.dragRec && sim && running) {
      const held = sim.animals.find((a) => a.held && this.fingers.has(a.touch));
      const carrying = held ? this.fingers.get(held.touch) : undefined;
      this.dragRec.frame(now, held?.touch, carrying, carrying?.real);
    }
    if (sim && running && !this.bot) {
      this.pace.frames++;
      this.pace.seconds += raw;
      if (raw > 0.034) this.pace.slow++;
    }
    if (sim && running) {
      this.acc += dt;
      const events: GameEvent[] = [];
      let guard = 0;
      while (this.acc >= STEP && guard++ < 24) {
        if (this.stopAt > 0 && sim.time >= this.stopAt) break;
        if (this.carryAt > 0 && sim.time >= this.carryAt) {
          this.carryAt = 0;
          this.demoCarry(sim);
        }
        if (this.bot) this.bot.step(STEP);
        sim.step(STEP);
        const drained = sim.drain();
        for (let i = 0; i < drained.length; i++) events.push(drained[i]);
        this.acc -= STEP;
      }
      if (guard >= 24) this.acc = 0;
      if (events.length > 0) {
        this.view.handle(events);
        this.onEvents(events);
      }
      this.view.update(dt, this.mode === "play" ? this.acc : 0);
      this.checkBest(sim);
      if (this.mode === "ending") {
        this.endTimer -= dt;
        if (this.endTimer <= 0) this.finishRun();
      }
    }
    // A paused or held picture does not change, so it is not painted again.
    if (this.sim && (running || this.needsDraw)) {
      this.view.draw();
      this.needsDraw = false;
    }
    this.meter(raw);

    // If the device cannot keep up, trade a little sharpness for smoothness.
    if (this.mode === "play" && !this.bot) {
      this.frames++;
      if (raw > 0.026) this.slow++;
      else if (raw < 0.021) this.fast++;
      if (this.frames >= 180) {
        // Dropped frames show up as a mix of quick and slow ones. A steady 30 a
        // second is a battery saver at work, and a softer picture would not help.
        const dropping = this.slow > 54 && this.fast > 12;
        if (dropping && this.view.dpr > 1.05) {
          this.view.maxDpr = Math.max(1, Math.round(this.view.dpr * 0.75 * 4) / 4);
          void this.layout();
        }
        this.frames = 0;
        this.slow = 0;
        this.fast = 0;
      }
    }
  }

  private meterAcc = 0;
  private meterFrames = 0;
  private meterWorst = 0;

  /** The frame rate readout from the hidden menu. */
  private meter(raw: number): void {
    if (!this.profile.secret.meter) {
      if (this.view.meterText) this.view.meterText = "";
      return;
    }
    this.meterAcc += raw;
    this.meterFrames++;
    this.meterWorst = Math.max(this.meterWorst, raw);
    if (this.meterAcc >= 0.5) {
      const fps = this.meterFrames / this.meterAcc;
      this.view.meterText = `${fps.toFixed(0)} fps   slowest ${(this.meterWorst * 1000).toFixed(0)} ms   ${this.canvas.width} x ${this.canvas.height} at ${this.view.dpr.toFixed(2)}x`;
      this.meterAcc = 0;
      this.meterFrames = 0;
      this.meterWorst = 0;
    }
  }

  /** Passing your old best mid-run gets a shout, like any good arcade game. */
  private checkBest(sim: GameSim): void {
    const best = this.profile.best[this.depot] ?? 0;
    if (!this.beatBest && !this.bot && best > 0 && sim.score > best && !sim.over) {
      this.beatBest = true;
      this.view.fx.show("NEW HIGHSCORE!", "", "#c2409f", 1.6);
      this.audio.sfx("perfect");
    }
  }

  private onEvents(events: GameEvent[]): void {
    for (const e of events) {
      if (e.type === "gameOver") {
        this.mode = "ending";
        this.endTimer = 1.5;
        this.audio.music(null);
        this.view.hideTip();
      } else if (e.type === "spawn" && this.sim) {
        const mouse = typeof matchMedia !== "undefined" && matchMedia("(hover: hover) and (pointer: fine)").matches;
        this.tip("carry", mouse ? "Click and hold an animal, then carry it to its box!" : "Tap and hold an animal, then carry it to its box!");
        const a = this.sim.animals.find((x) => x.id === e.id);
        if (a && a.rider === "pig") this.tip("pig", "A pig! Pigs don't go in boxes. Let it ride past.");
        if (a && a.gold && a.rider !== "pig") this.tip("gold", `A gold ${RIDER_INFO[a.rider].name.toLowerCase()}! Drop it in its box for a power-up.`);
      } else if (e.type === "boxed" && e.full) {
        this.tip("ship", "This box is full. Tap it to ship it!");
      } else if (e.type === "boxed") {
        this.tip("number", "That number is how many more will fit.");
      } else if (e.type === "seatLost") {
        this.tip("overdue", "Its spot on the belt is gone. Box it, quick!");
      }
    }
  }

  /** Shows a one-time hint. Each hint appears once per player, ever. */
  private tip(key: string, text: string): void {
    if (this.bot || this.profile.tips[key]) return;
    this.profile.tips[key] = true;
    this.view.showTip(text);
  }

  // ---- Game flow ------------------------------------------------------------------

  startGame(depot: DepotId, demo?: string): void {
    this.audio.unlock();
    this.depot = depot;
    const seedParam = this.params.get("seed");
    const seed = seedParam ? Number(seedParam) : (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;
    const sim = new GameSim(DEPOTS[depot], seed || 1);
    this.sim = sim;
    this.bot = demo ? new Bot(sim, BOT_SKILLS[demo] ?? BOT_SKILLS.good, 3) : null;
    this.pace = { frames: 0, seconds: 0, slow: 0 };
    if (!this.bot) stats.note("run_start", { depot });
    this.view.demo = this.bot !== null;
    this.view.attach(sim, this.profile.hat);
    this.acc = 0;
    this.frames = 0;
    this.slow = 0;
    this.fast = 0;
    this.needsDraw = true;
    this.beatBest = false;
    this.mode = "play";
    this.audio.duck(false);
    this.audio.setMusicRate(1);
    this.audio.music("game");
    this.showHud();
    // For screenshots and tests: jump ahead in time before the first frame,
    // and optionally hold still a little later (?demo=good&ff=58&stop=60).
    this.stopAt = demo ? Number(this.params.get("stop")) || 0 : 0;
    this.carryAt = this.stopAt > 0 && this.params.has("carry") ? this.stopAt - 0.3 : 0;
    const ff = Number(this.params.get("ff")) || 0;
    if (demo && ff > 0) {
      const events: GameEvent[] = [];
      for (let t = 0; t < ff && !sim.over; t += STEP) {
        this.bot?.step(STEP);
        sim.step(STEP);
        events.push(...sim.drain());
        if (events.length > 200) events.splice(0, events.length - 50);
      }
      this.view.update(0.016);
    }
  }

  /**
   * A test bench: a real game, stopped with a few animals on the belt, so an
   * automated thumb can pick them up, box them and ship the box.
   */
  private startLab(): void {
    this.startGame("classic");
    const sim = this.sim;
    if (!sim) return;
    for (let i = 0; i < 120 * 40 && !(sim.animals.length >= 3 && sim.animals[0].s > 330); i++) {
      sim.step(STEP);
      sim.drain();
    }
    sim.freeze = 1e9;
    this.view.update(0.016);
    this.needsDraw = true;
  }

  /** A line of plain text saying what the game is doing, for the automated playtests to read. */
  private startProbe(): void {
    const el = h("div", { id: "probe" });
    document.body.append(el);
    let frames = 0;
    let last = performance.now();
    const count = () => {
      frames++;
      requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    window.setInterval(() => {
      const now = performance.now();
      const fps = Math.round((frames * 1000) / Math.max(1, now - last));
      frames = 0;
      last = now;
      const at = (x: number, y: number) => {
        const p = this.view.toPage(x, y);
        return `${Math.round(p.x)},${Math.round(p.y)}`;
      };
      let text = `jb mode=${this.mode} fps=${fps} dpr=${this.view.dpr.toFixed(2)}`;
      const sim = this.sim;
      if (sim) {
        const a = sim.animals.find((x) => !x.held && x.rider !== "pig");
        const home = a ? sim.boxes.find((b) => b.species === a.rider) : undefined;
        const boxed = sim.boxes.reduce((n, b) => n + b.count, 0);
        text += ` score=${sim.score} hearts=${sim.hearts} boxed=${boxed} shipped=${sim.stats.shipped} held=${sim.animals.filter((x) => x.held).length} pause=${at(29, 25)}`;
        if (a && home) text += ` animal=${at(a.x, a.y)} box=${at(home.x, home.y)}`;
      }
      el.textContent = text;
    }, 400);
  }

  /** Picks up the animal nearest the middle of the screen and carries it most of the way to its box. */
  private demoCarry(sim: GameSim): void {
    let best: { a: GameSim["animals"][number]; bx: number; by: number } | null = null;
    let bestD = Infinity;
    for (const a of sim.animals) {
      if (a.held || a.rider === "pig") continue;
      const box = sim.boxes.find((b) => b.species === a.rider);
      if (!box || box.swap > 0 || box.count >= box.capacity) continue;
      const d = Math.hypot(a.x - 400, a.y - 200);
      if (d < bestD) {
        bestD = d;
        best = { a, bx: box.x, by: box.y };
      }
    }
    if (!best) return;
    const { a, bx, by } = best;
    const t = 0.52;
    sim.touchDown(4242, { x: a.x, y: a.y });
    sim.touchMove(4242, { x: a.x + (bx - a.x) * t, y: a.y + (by - 44 - a.y) * t + TUNING.liftY });
  }

  pause(): void {
    if (this.mode !== "play" || !this.sim) return;
    this.mode = "paused";
    // Put down anything in hand so nothing is stuck to a finger that left.
    for (const a of this.sim.animals.slice()) if (a.held) this.sim.touchCancel(a.touch);
    this.view.handle(this.sim.drain());
    this.audio.duck(true);
    this.showPause();
  }

  resume(): void {
    if (this.mode !== "paused") return;
    this.mode = "play";
    this.last = 0;
    this.acc = 0;
    this.audio.duck(false);
    this.showHud();
  }

  private quit(): void {
    if (this.sim && !this.bot && this.mode !== "results") stats.note("run_quit", this.runNote(this.sim), true);
    this.sim = null;
    this.bot = null;
    this.view.detach();
    this.audio.duck(false);
    this.showHome();
  }

  /** Counts a visit to one of the menu screens. */
  private seen(name: string): void {
    if (name !== this.lastSeen) stats.note("screen", { name });
    this.lastSeen = name;
  }

  /** How a run went, for the counter: the score sheet, and how smoothly this device ran it. */
  private runNote(sim: GameSim): Record<string, string | number | boolean> {
    const t = sim.stats;
    const hand = this.paces[this.pointer] ?? this.paces.touch;
    const boxed = Object.values(t.boxed).reduce((a, b) => a + b, 0);
    const powers = Object.values(t.powers).reduce((a, b) => a + b, 0);
    return {
      depot: this.depot,
      score: sim.score,
      round: sim.round,
      secs: Math.round(sim.time),
      boxed,
      perfects: t.perfects,
      streak: t.bestStreak,
      heartsLost: t.heartsLost,
      wrong: t.wrong + t.overfills + t.pigsBoxed,
      escaped: t.escaped,
      gold: t.goldBoxed,
      powers,
      fps: this.pace.seconds > 0 ? Math.round(this.pace.frames / this.pace.seconds) : 0,
      slowPct: this.pace.frames > 0 ? Math.round((1000 * this.pace.slow) / this.pace.frames) / 10 : 0,
      pointer: this.pointer,
      // How often this pointer skips a frame, and how long the carry waits for it. See core/glide.ts.
      skipPct: Math.round(hand.skip * 100),
      waitMs: Math.round(hand.wait * 10) / 10,
      dpr: Math.round(this.view.dpr * 100) / 100,
    };
  }

  private finishRun(): void {
    const sim = this.sim;
    if (!sim) return;
    if (this.params.has("attract")) return;
    this.mode = "results";
    const summary = this.bot ? null : applyRun(this.profile, this.depot, sim.stats);
    if (summary) {
      this.save();
      stats.note("run_end", { ...this.runNote(sim), newBest: summary.newBest, rank: summary.rankAfter.rank, runs: this.profile.totals.runs }, true);
      if (summary.rankAfter.rank > summary.rankBefore.rank) stats.note("rank_up", { rank: summary.rankAfter.rank });
    }
    this.audio.music("menu");
    this.showResults(
      summary ?? {
        depot: this.depot,
        score: sim.score,
        round: sim.round,
        best: this.profile.best[this.depot] ?? 0,
        newBest: false,
        missions: [],
        xpFromScore: 0,
        xpFromMissions: 0,
        rankBefore: rankForXp(this.profile.xp),
        rankAfter: rankForXp(this.profile.xp),
        unlocks: [],
      },
    );
  }

  // ---- Screens: shared bits ----------------------------------------------------------

  private set(...nodes: HTMLElement[]): void {
    this.atHome = false;
    this.ui.replaceChildren(...nodes);
  }

  /**
   * The Back button or gesture on Android. Returns whether the game used it.
   * If it did not, the app closes, which is what Back does on a title screen.
   */
  back(): boolean {
    if (this.mode === "play") {
      this.pause();
      return true;
    }
    // Paused stays paused, and a run that is ending is left to finish.
    if (this.mode === "paused" || this.mode === "ending") return true;
    if (this.mode === "results") {
      this.showHome();
      return true;
    }
    if (this.mode !== "menu") return false;
    // From the title screen Back leaves, unless a card (the hidden menu) is open over it.
    if (this.atHome && !this.ui.querySelector(".dim")) return false;
    this.showHome();
    return true;
  }

  private btn(label: string, iconSvg: string | null, cls: string, onTap: () => void, disabled = false): HTMLButtonElement {
    const b = h("button", { class: `btn ${cls}`, disabled, "aria-label": label || cls });
    if (iconSvg) b.insertAdjacentHTML("beforeend", iconSvg);
    if (label) b.append(h("span", { text: label }));
    press(b, () => {
      this.click();
      onTap();
    });
    return b;
  }

  /** The button Space and Enter press on a keyboard. */
  private mainBtn(label: string, iconSvg: string | null, onTap: () => void): HTMLButtonElement {
    const b = this.btn(label, iconSvg, "", onTap);
    b.dataset.main = "1";
    return b;
  }

  private sky(...children: HTMLElement[]): HTMLElement {
    return h(
      "div",
      { class: "screen sky" },
      h("div", { class: "cloud c1" }),
      h("div", { class: "cloud c2" }),
      h("div", { class: "cloud c3" }),
      ...children,
    );
  }

  private header(title: string, onBack: () => void, ...extra: HTMLElement[]): HTMLElement {
    return h("div", { class: "header" }, this.btn("", ICON.back, "round small", onBack), h("h1", { class: "title", text: title }), h("div", { class: "spacer" }), ...extra);
  }

  private bar(frac: number, cls = ""): HTMLElement {
    const inner = h("i");
    inner.style.width = `${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%`;
    return h("div", { class: `bar ${cls}` }, inner);
  }

  private rankChip(onTap: () => void): HTMLElement {
    const r = rankForXp(this.profile.xp);
    const chip = h(
      "button",
      { class: "rank-chip", "aria-label": "Rank and missions" },
      h("div", { class: "rank-num", text: String(r.rank) }),
      h("div", { class: "rank-text" }, h("div", { class: "rank-title", text: r.title }), this.bar(r.need > 0 ? r.into / r.need : 1)),
    );
    press(chip, () => {
      this.click();
      onTap();
    });
    return chip;
  }

  private missionRow(m: Mission, from: number, to: number, done: boolean): HTMLElement {
    const bar = this.bar(from / m.target, done ? "" : "pink");
    const fill = bar.firstElementChild as HTMLElement;
    window.setTimeout(() => (fill.style.width = `${Math.round(Math.min(1, to / m.target) * 100)}%`), 350);
    return h(
      "div",
      { class: `mission ${done ? "done" : ""}` },
      h(
        "div",
        { class: "mission-main" },
        h("div", { class: "mission-text", text: missionText(m) }),
        bar,
      ),
      h(
        "div",
        { class: "mission-xp" },
        h("div", { text: done ? "done!" : `+${m.xp} xp` }),
        h("div", { class: "mission-count", text: done ? `+${m.xp} xp` : `${fmt(Math.min(to, m.target))} / ${fmt(m.target)}` }),
      ),
    );
  }

  private unlockArt(u: Unlock): string {
    if (u.kind === "hat") return portrait("penguin", { hat: u.id, key: `u${u.id}` });
    return boxOpenSvg("lion", `u${u.id}`);
  }

  // ---- Home ----------------------------------------------------------------------------

  showHome(): void {
    this.lastSeen = "";
    this.mode = "menu";
    this.sim = null;
    this.view.detach();
    this.audio.music("menu");
    hideToast();

    const depotIndex = DEPOT_ORDER.indexOf(this.depot);
    const def = DEPOTS[this.depot];
    const open = depotUnlocked(this.profile, this.depot);
    const best = this.profile.best[this.depot] ?? 0;
    const info = open
      ? best > 0
        ? `best ${fmt(best)} · round ${this.profile.bestRound[this.depot] ?? 1}`
        : def.blurb
      : `unlocks at rank ${def.unlockRank}`;
    const cycle = (d: number) => {
      this.depot = DEPOT_ORDER[(depotIndex + d + DEPOT_ORDER.length) % DEPOT_ORDER.length];
      this.showHome();
    };
    const card = h(
      "div",
      { class: `depot-card ${open ? "" : "locked"}` },
      h("div", { class: "depot-name", text: def.name }),
      h("div", { class: "depot-info", text: info }),
    );
    const play = this.btn("play", ICON.play, "play", () => this.startGame(this.depot), !open);
    play.dataset.main = "1";

    const riders = ["penguin", "lion", "pig", "hippo", "elephant"] as const;
    const parade = h("div", { class: "parade" }, h("div", { class: "parade-belt" }));
    riders.forEach((r, i) => {
      const el = h("div", { class: "rider", html: portrait(r, { hat: r === "pig" ? undefined : this.profile.hat, key: `par${i}` }) });
      el.style.animationDelay = `${-i * 4.4}s`;
      (el.firstElementChild as HTMLElement).style.animationDelay = `${-i * 0.23}s`;
      parade.append(el);
    });

    const done = this.profile.missionsDone;
    const missions = this.btn("missions", ICON.missions, "small", () => this.showMissions());
    if (done > 0) missions.append(h("div", { class: "badge", text: String(done) }));

    this.set(
      this.sky(
        parade,
        h(
          "div",
          { class: "pad" },
          h("div", { class: "home-top" }, this.rankChip(() => this.showMissions()), this.btn("", ICON.gearDark, "round small white", () => this.showSettings())),
          h(
            "div",
            { class: "home-mid" },
            this.logo(),
            h(
              "div",
              { class: "home-play" },
              h(
                "div",
                { class: "depot" },
                this.btn("", ICON.prevDark, "round small white", () => cycle(-1)),
                card,
                this.btn("", ICON.nextDark, "round small white", () => cycle(1)),
              ),
              play,
            ),
            h("div", { class: "tiles" }, missions, this.btn("hats", ICON.hat, "small", () => this.showHats()), this.btn("how to play", ICON.help, "small", () => this.showHowTo(0))),
          ),
        ),
      ),
    );
    this.atHome = true;
  }

  /** The logo. Five quick taps on it open the hidden menu. */
  private logo(): HTMLElement {
    const el = h("div", { class: "logo", html: logoSvg() });
    let taps: number[] = [];
    el.addEventListener("pointerdown", () => {
      const now = performance.now();
      taps = taps.filter((t) => now - t < 1800);
      taps.push(now);
      if (taps.length >= 5) {
        taps = [];
        this.click();
        this.showSecret();
      }
    });
    return el;
  }

  private showSecret(): void {
    this.seen("secret");
    const sw = (key: "everything" | "meter", label: string) => {
      const s = h("button", { class: `switch ${this.profile.secret[key] ? "on" : ""}`, "aria-label": label });
      press(s, () => {
        const on = !this.profile.secret[key];
        this.profile.secret[key] = on;
        if (!on && key === "everything") {
          // Back to what the rank allows.
          if (!hatUnlocked(this.profile, this.profile.hat)) this.profile.hat = "none";
          if (!depotUnlocked(this.profile, this.depot)) this.depot = "classic";
        }
        this.save();
        s.classList.toggle("on", on);
        this.click();
      });
      return h("div", { class: "set-row" }, h("span", { text: label }), s);
    };
    const box = this.canvas.getBoundingClientRect();
    const overlay = h(
      "div",
      { class: "dim" },
      h(
        "div",
        { class: "card pause-card secret" },
        h("h1", { class: "title", text: "psst!" }),
        h("div", { class: "settings", style: "align-self:stretch" }, sw("everything", "unlock everything"), sw("meter", "show frame rate")),
        h("div", {
          class: "credits",
          style: "align-self:stretch",
          text: `build ${document.documentElement.dataset.build ?? "dev"} · ${Math.round(box.width)} x ${Math.round(box.height)} · ${(window.devicePixelRatio || 1).toFixed(2)}x${native.isApp ? " · app" : ""}`,
        }),
        h("div", { class: "row" }, this.btn("done", null, "", () => this.showHome())),
      ),
    );
    this.ui.append(overlay);
  }

  // ---- HUD -------------------------------------------------------------------------------
  // The score, hearts and pause button are painted by the game view, on the
  // canvas. While a round is on, the HTML layer holds one invisible button and
  // nothing else, so the page has no reason to redraw anything but the game.

  private showHud(): void {
    if (this.bot) {
      this.ui.replaceChildren();
      return;
    }
    const pause = h("button", { class: "hud-hit", "aria-label": "Pause" });
    const go = (e: Event) => {
      e.preventDefault();
      if (this.mode !== "play") return;
      this.click();
      this.pause();
    };
    // The moment the finger lands, not when it lifts: a pause should never be missed.
    pause.addEventListener("pointerdown", go);
    pause.addEventListener("click", go);
    this.ui.replaceChildren(pause);
  }

  private toggle(key: keyof Settings, svg: string, label: string): HTMLButtonElement {
    const b = h("button", { class: `btn round small toggle ${this.profile.settings[key] ? "" : "off"}`, html: svg, "aria-label": label, title: label });
    press(b, () => {
      const on = !this.profile.settings[key];
      this.setSetting(key, on);
      b.classList.toggle("off", !on);
      this.click();
    });
    return b;
  }

  private showPause(): void {
    const best = this.profile.best[this.depot] ?? 0;
    const overlay = h(
      "div",
      { class: "dim" },
      h(
        "div",
        { class: "card pause-card" },
        h("h1", { class: "title", text: "paused" }),
        h("div", { class: "kv" }, h("span", { html: `score to beat: <b>${fmt(best)}</b>` }), h("span", { html: `round: <b>${this.sim ? this.sim.round : 0}</b>` })),
        h(
          "div",
          { class: "row" },
          this.btn("resume", ICON.play, "", () => this.resume()),
          this.btn("restart", ICON.restart, "", () => this.startGame(this.depot)),
          this.btn("quit", ICON.home, "", () => this.quit()),
        ),
        h(
          "div",
          { class: "toggles" },
          this.toggle("music", ICON.music, "Music"),
          this.toggle("sfx", ICON.sound, "Sound effects"),
          this.toggle("haptics", ICON.buzz, "Vibration"),
        ),
      ),
    );
    this.ui.append(overlay);
  }

  // ---- Results -------------------------------------------------------------------------------

  private showResults(s: RunSummary): void {
    const rankUp = s.rankAfter.rank > s.rankBefore.rank;
    const xp = s.xpFromScore + s.xpFromMissions;
    const scoreEl = h("div", { class: "res-big", text: "0" });
    // Count the score up.
    const start = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / 900);
      scoreEl.textContent = fmt(Math.round(s.score * (1 - Math.pow(1 - k, 3))));
      if (k < 1 && scoreEl.isConnected) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    const left = h(
      "div",
      { class: "card res-score" },
      h("h1", { class: "title", text: "game over!" }),
      h("div", null, h("div", { class: "sub", text: "your score" }), scoreEl),
      s.newBest ? h("div", { class: "res-new", text: "new highscore!" }) : h("div", { class: "res-best", text: `highscore: ${fmt(s.best)}` }),
      h("div", { class: "res-best", text: `${DEPOTS[s.depot].name} · round ${s.round}` }),
      h("div", { class: "row" }, this.mainBtn("play again", ICON.restart, () => this.startGame(this.depot)), this.btn("", ICON.homeDark, "round white", () => this.showHome())),
    );

    const after = s.rankAfter;
    const fromFrac = rankUp ? 0 : s.rankBefore.need > 0 ? s.rankBefore.into / s.rankBefore.need : 1;
    const toFrac = after.need > 0 ? after.into / after.need : 1;
    const rankBar = this.bar(fromFrac);
    window.setTimeout(() => ((rankBar.firstElementChild as HTMLElement).style.width = `${Math.round(toFrac * 100)}%`), 500);
    const upcoming = nextUnlock(after.rank);
    const right = h(
      "div",
      { class: "card res-side" },
      h("h3", { text: "missions" }),
      ...(s.missions.length > 0
        ? s.missions.map((m) => this.missionRow(m.mission, m.before, m.after, m.completed))
        : [h("div", { class: "sub", text: "Demo run, nothing saved." })]),
      h(
        "div",
        { class: "rankline" },
        h("div", { class: "rank-num", text: String(after.rank) }),
        h(
          "div",
          { class: "rankline-main" },
          h(
            "div",
            { class: "rankline-top" },
            h("span", { text: after.title }),
            h("span", { text: after.rank >= MAX_RANK ? `+${fmt(xp)} xp · top rank` : `+${fmt(xp)} xp${upcoming ? ` · next: ${upcoming.unlocks[0].name}` : ""}` }),
          ),
          rankBar,
        ),
      ),
    );

    this.set(h("div", { class: "dim" }, h("div", { class: "results" }, left, right)));
    if (rankUp) {
      window.setTimeout(() => {
        if (this.mode === "results") this.showUnlocks(after.rank, after.title, s.unlocks.slice());
      }, 1100);
    }
  }

  private showUnlocks(rank: number, title: string, unlocks: Unlock[]): void {
    this.audio.sfx("rankUp");
    native.haptic("success");
    const u = unlocks.shift();
    const overlay = h("div", { class: "dim" });
    const card = h(
      "div",
      { class: "card unlock-card" },
      h("div", { class: "unlock-kicker", text: `rank ${rank}` }),
      h("h1", { class: "title", style: "text-transform:none", text: title }),
      u ? h("div", { class: "unlock-art", html: this.unlockArt(u) }) : null,
      u ? h("div", { class: "sub", text: u.kind === "hat" ? `New hat: ${u.name}!` : `New level: ${u.name}!` }) : null,
      this.btn(unlocks.length > 0 ? "next" : "ok!", null, "", () => {
        overlay.remove();
        if (u && u.kind === "hat" && this.profile.hat === "none") {
          this.profile.hat = u.id;
          this.save();
        }
        if (unlocks.length > 0) this.showUnlocks(rank, title, unlocks);
      }),
    );
    overlay.append(h("div", { class: "rays" }), card);
    this.ui.append(overlay);
  }

  // ---- Missions and rank -----------------------------------------------------------------------

  showMissions(): void {
    this.seen("missions");
    this.mode = "menu";
    const p = this.profile;
    const r = rankForXp(p.xp);
    const upcoming = nextUnlock(r.rank);
    const t = p.totals;
    const animals = SPECIES.reduce((n, s) => n + t.boxed[s], 0);
    const stat = (label: string, value: number) => h("div", { html: `${label} <b>${fmt(value)}</b>` });
    this.set(
      this.sky(
        h(
          "div",
          { class: "pad" },
          this.header("missions", () => this.showHome()),
          h(
            "div",
            { class: "two" },
            h(
              "div",
              { class: "card" },
              ...p.missions.map((m) => this.missionRow(m, m.progress, m.progress, false)),
              h("p", { class: "sub", text: "Finish missions to earn XP and rank up." }),
            ),
            h(
              "div",
              { class: "card" },
              h(
                "div",
                { class: "rankline", style: "margin-top:0" },
                h("div", { class: "rank-num", text: String(r.rank) }),
                h(
                  "div",
                  { class: "rankline-main" },
                  h("div", { class: "rankline-top" }, h("span", { text: r.title }), h("span", { text: r.need > 0 ? `${fmt(r.into)} / ${fmt(r.need)} xp` : "top rank" })),
                  this.bar(r.need > 0 ? r.into / r.need : 1),
                ),
              ),
              upcoming
                ? h(
                    "div",
                    { class: "ladder-next" },
                    h("div", { class: "ladder-art", html: this.unlockArt(upcoming.unlocks[0]) }),
                    h(
                      "div",
                      null,
                      h("div", { class: "sub", text: `rank ${upcoming.rank} unlocks` }),
                      h("div", { class: "rank-title", text: upcoming.unlocks.map((u) => u.name).join(" + ") }),
                    ),
                  )
                : h("div", { class: "ladder-next" }, h("div", { class: "rank-title", text: "That's everything. Nothing left to unlock." })),
              h(
                "div",
                { class: "stat-grid" },
                stat("runs", t.runs),
                stat("animals boxed", animals),
                stat("perfect packs", t.perfects),
                stat("boxes shipped", t.shipped),
                stat("pigs waved past", t.pigs),
                stat("best streak", t.bestStreak),
              ),
            ),
          ),
        ),
      ),
    );
  }

  // ---- Hats ----------------------------------------------------------------------------------------

  showHats(): void {
    this.seen("hats");
    this.mode = "menu";
    const grid = h("div", { class: "hats" });
    const model = ["penguin", "lion", "hippo", "elephant"] as const;
    HATS.forEach((hat, i) => {
      const open = hatUnlocked(this.profile, hat.id);
      const tile = h(
        "button",
        { class: `hat ${open ? "" : "locked"} ${this.profile.hat === hat.id ? "on" : ""}`, "aria-label": hat.name },
        h("span", { style: "display:contents", html: portrait(model[i % model.length], { hat: hat.id, key: `h${i}` }) }),
        h("div", { class: "hat-name", text: open ? hat.name : `rank ${hat.rank}` }),
      );
      press(tile, () => {
        this.click();
        if (!open) {
          toast(`${hat.name} unlocks at rank ${hat.rank}.`, 2200);
          return;
        }
        this.profile.hat = hat.id;
        this.save();
        this.showHats();
      });
      grid.append(tile);
    });
    this.set(this.sky(h("div", { class: "pad" }, this.header("hats", () => this.showHome()), h("div", { class: "scroll" }, grid))));
  }

  // ---- Settings --------------------------------------------------------------------------------------

  showSettings(): void {
    this.seen("settings");
    this.mode = "menu";
    const sw = (key: keyof Settings, label: string) => {
      const s = h("button", { class: `switch ${this.profile.settings[key] ? "on" : ""}`, "aria-label": label });
      press(s, () => {
        const on = !this.profile.settings[key];
        this.setSetting(key, on);
        s.classList.toggle("on", on);
        this.click();
      });
      return h("div", { class: "set-row" }, h("span", { text: label }), s);
    };
    let armed = false;
    const reset = h("button", { class: "linkbtn", text: "reset my progress" });
    press(reset, () => {
      if (!armed) {
        armed = true;
        reset.textContent = "sure? tap again to reset";
        return;
      }
      const keep = this.profile.settings;
      this.profile = newProfile();
      this.profile.settings = keep;
      this.depot = "classic";
      this.save();
      toast("Progress reset.", 2000);
      this.showSettings();
    });
    const privacy = h("button", { class: "linkbtn", text: "privacy policy" });
    press(privacy, () => native.openUrl("https://junglebox.aaronmorais.com/privacy.html"));
    this.set(
      this.sky(
        h(
          "div",
          { class: "pad" },
          this.header("options", () => this.showHome()),
          h(
            "div",
            { class: "two" },
            h(
              "div",
              { class: "card settings" },
              sw("music", "music"),
              sw("sfx", "sound effects"),
              sw("haptics", "vibration"),
              h("div", { class: "row", style: "justify-content:flex-start;margin-top:auto" }, this.btn("how to play", ICON.help, "small", () => this.showHowTo(0))),
            ),
            h(
              "div",
              { class: "card" },
              h("div", {
                class: "credits",
                html:
                  `<b>Jungle Box</b><br>` +
                  `a TapA Studios game, 2012 - 2026<br><br>` +
                  `<b>Aaron Morais<br>Anthony Wong<br>Priscilla Wong<br>Tony Guo</b><br><br>` +
                  `Thanks for playing!<br><br>` +
                  `Fonts: Fredoka and Rye (SIL Open Font License).<br>` +
                  `No ads. No tracking. Your save stays on this device.`,
              }),
              h("div", { class: "row", style: "justify-content:space-between;margin-top:auto" }, privacy, reset),
            ),
          ),
        ),
      ),
    );
  }

  // ---- How to play -----------------------------------------------------------------------------------

  showHowTo(page: number): void {
    this.seen("howto");
    this.mode = "menu";
    const P = (r: Parameters<typeof portrait>[0], o: Parameters<typeof portrait>[1] = {}) => portrait(r, { ...o, key: `ht${page}${r}${o.gold ? "g" : ""}${o.expr ?? ""}` });
    const box = (s: (typeof SPECIES)[number]) => boxOpenSvg(s, `ht${page}`);
    const mini = (html: string) => `<span class="mini">${html}</span>`;
    const arrow = `<span class="arrow">${ICON.arrow}</span>`;
    // Most of this is word for word from the 2012 how-to-play slides.
    const pages: { art: string; body: string }[] = [
      {
        art: P("penguin") + arrow + box("penguin"),
        body: `<h2>Your Job!</h2><p>Sort the animals into the appropriate boxes. The number of animals you need is indicated on the box.</p>`,
      },
      {
        art: P("penguin", { expr: "flail" }),
        body: `<p>1. tap &amp; hold the precious penguin</p><p>2. carry the penguin to the box</p><p>3. drop the penguin into the box</p><p>4. watch the number drop by one</p><p>5. tap the box to ship it</p>`,
      },
      {
        art: box("lion"),
        body: `<h2>Perfect Pack!</h2><p>Fill a box until its number hits zero, then ship it. That's a Perfect Pack, and it's worth way more points!</p><p>Box animals without a mistake to build a streak. Bigger streak, bigger points!</p>`,
      },
      {
        art: mini(P("pig")) + mini(P("hippo", { expr: "flail" })) + mini(box("elephant")),
        body:
          `<p class="lose">You <span class="big">LOSE A LIFE</span> if</p><ul>` +
          `<li>an animal reaches the other end of the belt</li>` +
          `<li>you drop an animal into the wrong box</li>` +
          `<li>a number on any box becomes negative</li>` +
          `<li>you drop a pig into any box</li></ul>`,
      },
      {
        art: mini(P("penguin", { gold: true })) + mini(P("elephant", { gold: true })) + mini(P("lion", { gold: true })) + mini(P("hippo", { gold: true })),
        body:
          `<h2>Power Ups!</h2><ul>` +
          `<li>A gold penguin freezes the conveyor belt</li>` +
          `<li>A gold elephant gives you an extra life (which you can store up to 5 lives)</li>` +
          `<li>A gold lion doubles your points</li>` +
          `<li>A gold hippo ships all your boxes</li></ul><p class="lose">Drop a gold animal into its box to use it.</p>`,
      },
      {
        art: P("lion") + P("elephant"),
        body: `<h2>Good luck<br>&amp;<br>have fun! =)</h2>`,
      },
    ];
    const n = pages.length;
    const i = Math.max(0, Math.min(n - 1, page));
    this.howPage = i;
    const pg = pages[i];
    const dots = h("div", { class: "dots" });
    for (let k = 0; k < n; k++) dots.append(h("i", { class: k === i ? "on" : "" }));
    const last = i === n - 1;
    this.set(
      this.sky(
        h(
          "div",
          { class: "pad" },
          this.header("how to play", () => this.showHome()),
          h(
            "div",
            { class: "howto" },
            this.btn("", ICON.back, "round small white", () => this.showHowTo(i - 1), i === 0),
            h("div", { class: "card" }, h("div", { class: "howto-art", html: pg.art }), h("div", { class: "howto-body", html: pg.body })),
            last ? this.btn("", ICON.play, "round", () => this.startGame(depotUnlocked(this.profile, this.depot) ? this.depot : "classic")) : this.btn("", ICON.next, "round small", () => this.showHowTo(i + 1)),
          ),
          dots,
        ),
      ),
    );
    // The white back arrow uses the dark glyph.
    const first = this.ui.querySelector(".howto > .btn.white");
    if (first) first.innerHTML = ICON.prevDark;
  }
}
