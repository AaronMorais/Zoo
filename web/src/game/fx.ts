// Small moving things that make the game feel alive: particles, score
// popups, banners, screen shake.

export type Shape = "star" | "dot" | "rect" | "spark" | "heart" | "drop";

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  t: number;
  life: number;
  size: number;
  rot: number;
  spin: number;
  color: string;
  shape: Shape;
}

export interface Popup {
  text: string;
  x: number;
  y: number;
  t: number;
  life: number;
  size: number;
  color: string;
}

export interface Banner {
  text: string;
  sub: string;
  t: number;
  life: number;
  color: string;
}

export class Fx {
  particles: Particle[] = [];
  popups: Popup[] = [];
  banner: Banner | null = null;
  shake = 0;
  flash = 0;
  flashColor = "240,62,62";
  time = 0;

  burst(x: number, y: number, n: number, colors: string[], shape: Shape, speed = 160, size = 7, life = 0.6, g = 380): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.45 + Math.random() * 0.75);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - speed * 0.35,
        g,
        t: 0,
        life: life * (0.7 + Math.random() * 0.6),
        size: size * (0.6 + Math.random() * 0.8),
        rot: Math.random() * 6.28,
        spin: (Math.random() - 0.5) * 12,
        color: colors[(Math.random() * colors.length) | 0],
        shape,
      });
    }
    if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);
  }

  popup(text: string, x: number, y: number, color = "#ffffff", size = 22, life = 0.9): void {
    this.popups.push({ text, x, y, t: 0, life, size, color });
    if (this.popups.length > 40) this.popups.shift();
  }

  show(text: string, sub = "", color = "#c2409f", life = 1.5): void {
    this.banner = { text, sub, t: 0, life, color };
  }

  update(dt: number): void {
    this.time += dt;
    for (const p of this.particles) {
      p.t += dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
    }
    this.particles = this.particles.filter((p) => p.t < p.life);
    for (const p of this.popups) p.t += dt;
    this.popups = this.popups.filter((p) => p.t < p.life);
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t >= this.banner.life) this.banner = null;
    }
    this.shake = Math.max(0, this.shake - dt * 26);
    this.flash = Math.max(0, this.flash - dt * 2.6);
  }

  clear(): void {
    this.particles = [];
    this.popups = [];
    this.banner = null;
    this.shake = 0;
    this.flash = 0;
  }
}

/** Text with a thick dark outline, the look of the numbers on the 2012 boxes. */
export function outlined(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  stroke = "#1d1a2b",
  weight = 700,
  strokeWidth = size * 0.2,
): void {
  ctx.font = `${weight} ${size}px Fredoka, "Arial Rounded MT Bold", "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  ctx.lineWidth = strokeWidth;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

export function drawShape(ctx: CanvasRenderingContext2D, shape: Shape, size: number): void {
  switch (shape) {
    case "dot":
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "rect":
      ctx.fillRect(-size * 0.6, -size * 0.4, size * 1.2, size * 0.8);
      break;
    case "spark":
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.quadraticCurveTo(0, 0, size, 0);
      ctx.quadraticCurveTo(0, 0, 0, size);
      ctx.quadraticCurveTo(0, 0, -size, 0);
      ctx.quadraticCurveTo(0, 0, 0, -size);
      ctx.fill();
      break;
    case "drop":
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.quadraticCurveTo(size * 0.8, size * 0.2, 0, size * 0.7);
      ctx.quadraticCurveTo(-size * 0.8, size * 0.2, 0, -size);
      ctx.fill();
      break;
    case "heart": {
      const s = size / 16;
      ctx.beginPath();
      ctx.moveTo(0, 11 * s);
      ctx.bezierCurveTo(-13 * s, 2 * s, -14 * s, -6 * s, -10.5 * s, -10 * s);
      ctx.bezierCurveTo(-7 * s, -14 * s, -2 * s, -13 * s, 0, -8.5 * s);
      ctx.bezierCurveTo(2 * s, -13 * s, 7 * s, -14 * s, 10.5 * s, -10 * s);
      ctx.bezierCurveTo(14 * s, -6 * s, 13 * s, 2 * s, 0, 11 * s);
      ctx.fill();
      break;
    }
    case "star": {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? size : size * 0.45;
        const a = (Math.PI * i) / 5 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
}
