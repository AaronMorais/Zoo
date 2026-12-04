// Sound. The music and three of the effects are Tony Guo's original 2012
// GarageBand recordings, played as they were. Everything else is made on the
// spot with Web Audio oscillators, so there are no other sound files.

import { Rider } from "../core/defs";

export type Track = "menu" | "game";
type Sample = "pickup" | "countdown" | "gameover";

export type Sfx =
  | "grab"
  | "release"
  | "boxed"
  | "wrong"
  | "ship"
  | "perfect"
  | "arrive"
  | "heartLost"
  | "heartGain"
  | "freeze"
  | "roar"
  | "fresh"
  | "tick"
  | "round"
  | "streakUp"
  | "pig"
  | "escape"
  | "gold"
  | "rankUp"
  | "empty"
  | "count"
  | "go"
  | "gameover"
  | "mission";

const GRAB_PITCH: Record<Rider, number> = { penguin: 1.3, lion: 0.95, hippo: 0.8, elephant: 0.68, pig: 1.12 };

declare global {
  interface Navigator {
    audioSession?: { type: string };
  }
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

export class GameAudio {
  musicOn = true;
  sfxOn = true;

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();
  private musicNode: AudioBufferSourceNode | null = null;
  private musicTrack: Track | null = null;
  private wanted: Track | null = null;
  private rate = 1;
  private noiseBuffer: AudioBuffer | null = null;
  private base = "audio/";

  /** Creates the audio graph. Safe to call before any tap; sound starts on `unlock`. */
  init(): void {
    if (this.ctx) return;
    const Ctor = window.AudioContext ?? window.webkitAudioContext;
    if (!Ctor) return;
    try {
      // "ambient" lets the player's own music keep playing and obeys the silent switch on iOS.
      if (navigator.audioSession) navigator.audioSession.type = "ambient";
    } catch {
      // Not supported everywhere. The default is fine.
    }
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    // A gentle limiter so a pile-up of effects over the music never crackles.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    this.master.connect(limiter);
    limiter.connect(ctx.destination);
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.42;
    this.musicGain.connect(this.master);
    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = 0.8;
    this.sfxGain.connect(this.master);
    const n = ctx.sampleRate;
    this.noiseBuffer = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    let seed = 22222;
    for (let i = 0; i < n; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = (seed / 2147483647) * 2 - 1;
    }
    for (const s of ["pickup", "countdown", "gameover"] as Sample[]) void this.load(s);
  }

  /** Call from a tap. Browsers only allow sound to start from a user gesture. */
  unlock(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state !== "running") {
      void ctx.resume().then(() => {
        if (this.wanted && !this.musicNode) this.music(this.wanted);
      });
    }
  }

  /** Pauses all sound when the app goes to the background, resumes when it returns. */
  setActive(active: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (active) void ctx.resume().catch(() => undefined);
    else void ctx.suspend().catch(() => undefined);
  }

  private load(name: string): Promise<AudioBuffer | null> {
    const have = this.buffers.get(name);
    if (have) return Promise.resolve(have);
    const pending = this.loading.get(name);
    if (pending) return pending;
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve(null);
    const job = fetch(`${this.base}${name}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then(
        (data) =>
          new Promise<AudioBuffer | null>((resolve) => {
            // The callback form works on every WebKit, old and new.
            ctx.decodeAudioData(
              data,
              (buf) => resolve(buf),
              () => resolve(null),
            );
          }),
      )
      .then((buf) => {
        if (buf) this.buffers.set(name, buf);
        return buf;
      })
      .catch(() => null);
    this.loading.set(name, job);
    return job;
  }

  // ---- Music -------------------------------------------------------------

  /** Switches the music. Pass null for silence. */
  music(track: Track | null): void {
    this.wanted = track;
    const ctx = this.ctx;
    if (!ctx || !this.musicGain) return;
    if (!this.musicOn || track === null) {
      this.stopMusic();
      return;
    }
    if (this.musicTrack === track && this.musicNode) return;
    void this.load(track).then((buf) => {
      if (!buf || this.wanted !== track || !this.musicOn || !this.ctx || !this.musicGain) return;
      if (this.musicTrack === track && this.musicNode) return;
      if (this.ctx.state !== "running") return;
      this.stopMusic();
      const node = this.ctx.createBufferSource();
      node.buffer = buf;
      node.loop = true;
      node.playbackRate.value = track === "game" ? this.rate : 1;
      node.connect(this.musicGain);
      node.start();
      this.musicNode = node;
      this.musicTrack = track;
    });
  }

  private stopMusic(): void {
    if (this.musicNode) {
      try {
        this.musicNode.stop();
      } catch {
        // Already stopped.
      }
      this.musicNode.disconnect();
    }
    this.musicNode = null;
    this.musicTrack = null;
  }

  /** Speeds the game music up a touch as the rounds go by. */
  setMusicRate(rate: number): void {
    this.rate = rate;
    if (this.musicNode && this.musicTrack === "game" && this.ctx) {
      this.musicNode.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.4);
    }
  }

  setMusicOn(on: boolean): void {
    this.musicOn = on;
    if (on) this.music(this.wanted);
    else this.stopMusic();
  }

  /** Dips the music while the game is paused. */
  duck(on: boolean): void {
    if (this.musicGain && this.ctx) this.musicGain.gain.setTargetAtTime(on ? 0.12 : 0.42, this.ctx.currentTime, 0.08);
  }

  // ---- Effects -----------------------------------------------------------

  private sample(name: Sample, rate = 1, gain = 1): void {
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf || !this.sfxGain) return;
    const node = ctx.createBufferSource();
    node.buffer = buf;
    node.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    node.connect(g);
    g.connect(this.sfxGain);
    node.start();
  }

  /** One oscillator note with a quick attack and an exponential fade. */
  private tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  /** A burst of filtered noise whose filter sweeps from f0 to f1. */
  private noise(kind: BiquadFilterType, f0: number, f1: number, dur: number, gain: number, delay = 0, q = 1.2): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = kind;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) filter.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }

  /** `pitch` shifts the effect up or down (1 = as written). `rider` picks the grab squeak. */
  sfx(name: Sfx, pitch = 1, rider?: Rider): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn || ctx.state !== "running") return;
    const p = pitch;
    switch (name) {
      case "grab": {
        const k = (rider ? GRAB_PITCH[rider] : 1) * p;
        this.tone("sine", 520 * k, 940 * k, 0.07, 0.22);
        this.tone("sine", 900 * k, 700 * k, 0.06, 0.12, 0.06);
        break;
      }
      case "release":
        this.tone("sine", 260, 130, 0.09, 0.16);
        break;
      case "boxed":
        this.sample("pickup", p, 0.7);
        this.tone("sine", 880 * p, 330 * p, 0.07, 0.2);
        break;
      case "wrong":
        this.tone("square", 150, 110, 0.24, 0.12);
        this.tone("sawtooth", 113, 80, 0.26, 0.1);
        this.noise("lowpass", 900, 200, 0.2, 0.16);
        break;
      case "ship":
        this.noise("bandpass", 500, 2600, 0.2, 0.3);
        this.tone("sine", 170, 60, 0.14, 0.34, 0.03);
        break;
      case "perfect":
        [1047, 1319, 1568, 2093].forEach((f, i) => {
          this.tone("triangle", f * p, f * p, 0.34, 0.17, i * 0.055);
          this.tone("sine", f * 2 * p, f * 2 * p, 0.2, 0.05, i * 0.055);
        });
        break;
      case "arrive":
        this.tone("sine", 150, 62, 0.11, 0.3);
        this.noise("lowpass", 1400, 300, 0.07, 0.14);
        break;
      case "heartLost":
        this.tone("triangle", 440, 220, 0.2, 0.24);
        this.tone("triangle", 330, 147, 0.3, 0.24, 0.16);
        this.noise("lowpass", 500, 120, 0.3, 0.2);
        break;
      case "heartGain":
        [659, 831, 988, 1319].forEach((f, i) => this.tone("triangle", f, f, 0.3, 0.18, i * 0.07));
        break;
      case "freeze":
        [3520, 2794, 2349, 1976, 1568].forEach((f, i) => this.tone("sine", f, f * 0.97, 0.5, 0.07, i * 0.05));
        this.noise("highpass", 6000, 3000, 0.5, 0.07);
        break;
      case "roar":
        this.tone("sawtooth", 95, 150, 0.28, 0.2);
        this.tone("sawtooth", 150, 80, 0.4, 0.2, 0.26);
        this.noise("bandpass", 300, 900, 0.6, 0.22, 0, 0.7);
        break;
      case "fresh":
        this.noise("bandpass", 400, 3000, 0.3, 0.26);
        [523, 659, 784, 1047].forEach((f, i) => this.tone("triangle", f, f, 0.22, 0.16, 0.08 + i * 0.06));
        break;
      case "tick":
        this.tone("sine", 1100 * p, 800 * p, 0.035, 0.14);
        break;
      case "round":
        this.tone("sine", 1480, 1480, 0.12, 0.14);
        this.tone("sine", 1976, 1976, 0.22, 0.14, 0.12);
        break;
      case "streakUp":
        this.tone("triangle", 660 * p, 990 * p, 0.09, 0.2);
        this.tone("triangle", 990 * p, 1320 * p, 0.14, 0.2, 0.09);
        break;
      case "pig":
        this.tone("sawtooth", 330, 220, 0.09, 0.1);
        this.tone("sawtooth", 300, 200, 0.11, 0.1, 0.12);
        this.noise("bandpass", 900, 700, 0.22, 0.1, 0, 4);
        break;
      case "escape":
        this.tone("sine", 1250, 280, 0.38, 0.2);
        break;
      case "gold":
        [2637, 3136, 3951, 3520].forEach((f, i) => this.tone("sine", f, f, 0.16, 0.09, i * 0.06));
        break;
      case "rankUp":
        [523, 659, 784].forEach((f, i) => this.tone("triangle", f, f, 0.16, 0.2, i * 0.11));
        [1047, 1319, 1568].forEach((f) => this.tone("triangle", f, f, 0.7, 0.14, 0.34));
        break;
      case "mission":
        this.tone("triangle", 784, 784, 0.12, 0.18);
        this.tone("triangle", 1175, 1175, 0.3, 0.18, 0.11);
        break;
      case "empty":
        this.tone("sine", 190, 120, 0.07, 0.2);
        break;
      case "count":
        this.sample("countdown", 1, 0.9);
        break;
      case "go":
        this.sample("countdown", 1.335, 1);
        break;
      case "gameover":
        this.sample("gameover", 1, 0.9);
        break;
    }
  }
}
