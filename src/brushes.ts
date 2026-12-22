// Procedural brush library: tip shapes, paper grains and 130+ brush presets.
// Everything is generated in code — no bitmap assets.
import { rng, makeCanvas, ctx2d, clamp } from './util';
import { TileNoise, fbm, octaves, cellular } from './noise';
import { STUDIO } from './config';

export type Blend = 'source-over' | 'multiply' | 'lighter' | 'screen';
export type AngleMode = 'fixed' | 'dir' | 'rand' | 'azimuth';

export interface TipSpec { shape: string; seed?: number; [k: string]: number | string | undefined }
export interface GrainSpec { tex: string; scale: number; depth: number; pressure: number }

export interface Brush {
  id: number;
  group: number;
  sg?: number;           // Studio's family for the brush (Sketch keeps `group`)
  tip: TipSpec;
  size: number;          // default diameter in document px
  opacity: number;       // default stroke opacity
  flow: number;          // per-dab alpha
  spacing: number;       // fraction of diameter
  pSize: number;         // pressure → size influence 0..1
  pOpacity: number;      // pressure → flow influence 0..1
  minSize: number;       // size at zero pressure (fraction)
  tiltSize: number;      // tilt widens the dab (pencil shading)
  tiltOpacity: number;   // tilt lightens the dab
  angleMode: AngleMode;
  angle: number;         // degrees
  angleJitter: number;   // degrees
  roundness: number;
  scatter: number;       // fraction of diameter
  count: number;         // dabs per step
  sizeJitter: number;
  opacityJitter: number;
  hueJitter: number;     // degrees
  lightJitter: number;   // 0..1
  grain: GrainSpec | null;
  taperStart: number;    // fraction of a "taper length" (×size)
  taperEnd: number;
  blend: Blend;
  wet: number;           // colour pick-up from canvas (paint mixing)
  speedThin: number;     // thin line with speed when there is no pen pressure
  ribbon?: number;       // knife mark painted from a real stroke (ribbon.ts)
  lift?: number;         // the blender also lifts colour off (a tissue), 0..1
  knifeMode?: 'scrape' | 'push'; // a knife that takes paint away, or pushes what is there without adding any
}

// ---------------------------------------------------------------- tip shapes
type TipGen = (res: number, p: TipSpec, r: () => number) => HTMLCanvasElement;

function fromAlpha(res: number, f: (nx: number, ny: number, rr: number) => number) {
  const c = makeCanvas(res, res), g = ctx2d(c);
  const img = g.createImageData(res, res), d = img.data;
  for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
    const nx = ((x + 0.5) / res) * 2 - 1, ny = ((y + 0.5) / res) * 2 - 1;
    const a = clamp(f(nx, ny, Math.hypot(nx, ny)));
    const i = (y * res + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.round(a * 255);
  }
  g.putImageData(img, 0, 0);
  return c;
}
const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
function roundAlpha(rr: number, hard: number, res: number) {
  if (rr >= 1) return 0;
  const aa = 2.2 / res;
  return smooth((1 - rr) / Math.max(1 - hard, aa));
}
function withCanvas(res: number, draw: (g: CanvasRenderingContext2D, s: number) => void) {
  const c = makeCanvas(res, res), g = ctx2d(c);
  g.fillStyle = '#fff'; g.strokeStyle = '#fff';
  draw(g, res);
  return c;
}
const nz = (seed: number, base = 4, n = 4) => octaves(base, n, seed);

const TIPS: Record<string, TipGen> = {
  round: (res, p) => fromAlpha(res, (_x, _y, rr) => roundAlpha(rr, +(p.hard ?? 1), res)),

  grainy: (res, p) => {
    const o = nz(p.seed as number, 4, 4), dens = +(p.dens ?? 0.5);
    return fromAlpha(res, (x, y, rr) => {
      const n = fbm(o, (x + 1) / 2, (y + 1) / 2);
      return roundAlpha(rr, +(p.hard ?? 0.6), res) * smooth((n - (1 - dens) * 0.7) / 0.25);
    });
  },

  pastel: (res, p) => {
    const o = nz(p.seed as number, 6, 4), e = nz((p.seed as number) + 5, 3, 3);
    return fromAlpha(res, (x, y, rr) => {
      const ang = Math.atan2(y, x);
      const edge = 0.78 + 0.22 * fbm(e, (Math.cos(ang) + 1) / 2, (Math.sin(ang) + 1) / 2);
      const n = fbm(o, (x + 1) / 2, (y + 1) / 2);
      return smooth((edge - rr) / 0.12) * (0.55 + 0.45 * smooth((n - 0.3) / 0.4));
    });
  },

  water: (res, p) => {
    const e = nz(p.seed as number, 3, 4), o = nz((p.seed as number) + 9, 5, 4);
    const inner = +(p.inner ?? 0.45), rim = +(p.rim ?? 1);
    return fromAlpha(res, (x, y, rr) => {
      const ang = Math.atan2(y, x);
      const edge = 0.8 + 0.2 * fbm(e, (Math.cos(ang) + 1) / 2, (Math.sin(ang) + 1) / 2);
      const t = rr / edge;
      if (t >= 1) return 0;
      const body = inner + (rim - inner) * Math.pow(smooth((t - 0.55) / 0.4), 2);
      const fade = smooth((1 - t) / 0.08);
      return body * fade * (0.8 + 0.2 * fbm(o, (x + 1) / 2, (y + 1) / 2));
    });
  },

  chisel: (res, p) => withCanvas(res, (g, s) => {
    const t = +(p.thick ?? 0.18), w = s * 0.96, h = Math.max(1.5, s * t);
    const rad = Math.min(h / 2, s * 0.03);
    g.beginPath(); g.roundRect((s - w) / 2, (s - h) / 2, w, h, rad); g.fill();
  }),

  square: (res, p) => withCanvas(res, (g, s) => {
    const w = s * +(p.w ?? 0.9);
    g.fillRect((s - w) / 2, (s - w) / 2, w, w);
  }),

  bristle: (res, p, r) => withCanvas(res, (g, s) => {
    const n = +(p.n ?? 40), flat = +(p.flat ?? 0), fan = +(p.fan ?? 0);
    for (let i = 0; i < n; i++) {
      let x: number, y: number;
      if (fan) {
        const a = -Math.PI / 2 + (i / (n - 1) - 0.5) * 1.6; const rr = 0.55 + r() * 0.4;
        x = Math.cos(a) * rr; y = Math.sin(a) * rr + 0.45;
      } else if (flat) {
        x = (i / (n - 1)) * 1.7 - 0.85 + (r() - 0.5) * 0.06; y = (r() - 0.5) * 0.28;
      } else {
        const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * 0.82; x = Math.cos(a) * rr; y = Math.sin(a) * rr;
      }
      const rad = s * (0.035 + r() * +(p.dot ?? 0.07));
      g.globalAlpha = 0.35 + r() * 0.65;
      g.beginPath(); g.arc((x + 1) * s / 2, (y + 1) * s / 2, rad, 0, Math.PI * 2); g.fill();
    }
  }),

  hair: (res, p, r) => withCanvas(res, (g, s) => {
    const n = +(p.n ?? 24);
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const y = (r() - 0.5) * 1.6, len = 0.4 + r() * 0.6, x = (r() - 0.5) * (1.6 - len);
      g.globalAlpha = 0.3 + r() * 0.7; g.lineWidth = Math.max(0.8, s * (0.012 + r() * +(p.w ?? 0.02)));
      g.beginPath(); g.moveTo((x - len / 2 + 1) * s / 2, (y + 1) * s / 2); g.lineTo((x + len / 2 + 1) * s / 2, (y + 1) * s / 2); g.stroke();
    }
  }),

  splatter: (res, p, r) => withCanvas(res, (g, s) => {
    const n = +(p.n ?? 30), big = +(p.big ?? 0.08);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, rr = Math.pow(r(), +(p.spread ?? 0.7)) * 0.85;
      const rad = s * (0.006 + Math.pow(r(), 3) * big);
      const x = (Math.cos(a) * rr + 1) * s / 2, y = (Math.sin(a) * rr + 1) * s / 2;
      g.globalAlpha = 0.6 + r() * 0.4;
      g.beginPath();
      if (r() < +(p.drops ?? 0.15)) g.ellipse(x, y, rad * 2.2, rad * 0.8, a, 0, Math.PI * 2);
      else g.arc(x, y, rad, 0, Math.PI * 2);
      g.fill();
    }
  }),

  spray: (res, p, r) => withCanvas(res, (g, s) => {
    const n = +(p.n ?? 300), dot = +(p.dot ?? 0.008);
    for (let i = 0; i < n; i++) {
      // gaussian-ish radial falloff
      const a = r() * Math.PI * 2, rr = Math.min(0.95, Math.abs((r() + r() + r() - 1.5) / 1.5) * 1.1);
      g.globalAlpha = 0.4 + r() * 0.6;
      g.beginPath(); g.arc((Math.cos(a) * rr + 1) * s / 2, (Math.sin(a) * rr + 1) * s / 2, Math.max(0.5, s * dot * (0.5 + r())), 0, Math.PI * 2); g.fill();
    }
  }),

  cloud: (res, p) => {
    const o = nz(p.seed as number, 3, 5);
    return fromAlpha(res, (x, y, rr) => {
      const n = fbm(o, (x + 1) / 2, (y + 1) / 2, 0.55);
      const fall = smooth((1 - rr) / 0.7);
      return fall * smooth((n - 0.32) / 0.38) * +(p.a ?? 1);
    });
  },

  noiseTip: (res, p) => {
    const o = nz(p.seed as number, +(p.base ?? 8), 3);
    return fromAlpha(res, (x, y, rr) => roundAlpha(rr, 0.4, res) * smooth((fbm(o, (x + 1) / 2, (y + 1) / 2) - 0.35) / 0.3));
  },

  sponge: (res, p) => {
    const size = 128, cel = cellular(size, +(p.cells ?? 7), p.seed as number);
    return fromAlpha(res, (x, y, rr) => {
      const u = Math.min(size - 1, Math.floor((x + 1) / 2 * size)), v = Math.min(size - 1, Math.floor((y + 1) / 2 * size));
      return roundAlpha(rr, 0.5, res) * smooth((cel[v * size + u] - 0.25) / 0.25);
    });
  },

  weave: (res, p) => fromAlpha(res, (x, y, rr) => {
    const f = +(p.f ?? 9) * Math.PI;
    const a = Math.abs(Math.sin(x * f)), b = Math.abs(Math.sin(y * f));
    const w = (Math.sin(x * f) * Math.sin(y * f) > 0 ? a : b);
    return roundAlpha(rr, 0.5, res) * (0.35 + 0.65 * w);
  }),

  hatch: (res, p) => fromAlpha(res, (x, y, rr) => {
    const f = +(p.f ?? 6) * Math.PI;
    let v = smooth((Math.abs(Math.sin(x * f)) - 0.8) / 0.12);
    if (p.cross) v = Math.max(v, smooth((Math.abs(Math.sin(y * f)) - 0.8) / 0.12));
    return roundAlpha(rr, 0.6, res) * v;
  }),

  halftone: (res, p) => fromAlpha(res, (x, y, rr) => {
    const f = +(p.f ?? 5);
    const cx = (Math.floor((x + 1) * f) + 0.5) / f - 1, cy = (Math.floor((y + 1) * f) + 0.5) / f - 1;
    const cr = Math.hypot(cx, cy); if (cr > 1) return 0;
    const dotR = (1 - cr) * 0.48 / f + 0.08 / f;
    return smooth((dotR - Math.hypot(x - cx, y - cy)) * res / 3);
  }),

  ring: (res) => fromAlpha(res, (_x, _y, rr) => (rr >= 1 ? 0 : (0.35 + 0.65 * smooth((rr - 0.8) / 0.15)) * smooth((1 - rr) * res / 3))),

  glow: (res) => fromAlpha(res, (_x, _y, rr) => (rr >= 1 ? 0 : Math.max(smooth((0.28 - rr) / 0.12), Math.pow(1 - rr, 2.2) * 0.6))),

  star: (res, p) => withCanvas(res, (g, s) => {
    const n = +(p.n ?? 5), inner = +(p.inner ?? 0.42);
    g.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / n, rr = (i % 2 ? inner : 0.96) * s / 2;
      g.lineTo(s / 2 + Math.cos(a) * rr, s / 2 + Math.sin(a) * rr);
    }
    g.closePath(); g.fill();
  }),

  sparkle: (res) => withCanvas(res, (g, s) => {
    const c = s / 2;
    const gr = g.createRadialGradient(c, c, 0, c, c, c * 0.5);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    g.fillStyle = '#fff';
    for (const [len, w, rot] of [[0.98, 0.06, 0], [0.55, 0.045, Math.PI / 4]]) {
      g.save(); g.translate(c, c); g.rotate(rot);
      for (let k = 0; k < 2; k++) {
        g.rotate(Math.PI / 2 * k);
        g.beginPath(); g.moveTo(-len * c, 0); g.quadraticCurveTo(0, -w * s, len * c, 0); g.quadraticCurveTo(0, w * s, -len * c, 0); g.fill();
      }
      g.restore();
    }
  }),

  leaf: (res, p, r) => withCanvas(res, (g, s) => {
    const n = +(p.n ?? 1);
    for (let i = 0; i < n; i++) {
      g.save();
      const k = n === 1 ? 1 : 0.42 + r() * 0.2;
      if (n > 1) { const a = r() * Math.PI * 2, d = r() * 0.55; g.translate(s / 2 + Math.cos(a) * d * s / 2, s / 2 + Math.sin(a) * d * s / 2); g.rotate(r() * Math.PI * 2); }
      else g.translate(s / 2, s / 2);
      const L = s * 0.48 * k, W = s * 0.2 * k;
      g.globalAlpha = n > 1 ? 0.65 + r() * 0.35 : 1;
      g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(-L * 0.1, -W * 1.4, L, 0); g.quadraticCurveTo(-L * 0.1, W * 1.4, -L, 0); g.fill();
      g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 0.45; g.lineWidth = Math.max(0.6, s * 0.012 * k);
      g.beginPath(); g.moveTo(-L * 0.9, 0); g.lineTo(L * 0.85, 0); g.stroke();
      g.restore();
    }
  }),

  // a stamp from a picture (public-studio/stamps): drawn once it has arrived
  img: (res, p) => withCanvas(res, (g, s) => {
    const im = stampImgs.get(p.name as string);
    if (im?.complete && im.naturalWidth) { g.drawImage(im, 0, 0, s, s); return; }
    g.beginPath(); g.arc(s / 2, s / 2, s * 0.3, 0, Math.PI * 2); g.fill();
  }),

  // a bird in flight, seen from the side: body, head, beak, tail and one raised wing
  bird: (res, p, r) => withCanvas(res, (g, s) => {
    const k = 0.85 + r() * 0.3, c = s / 2;
    g.save(); g.translate(c, c); g.rotate((+(p.tilt ?? 0) * Math.PI) / 180); g.scale(k, k);
    g.beginPath(); g.ellipse(0, 0, s * 0.27, s * 0.12, -0.12, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(s * 0.24, -s * 0.1, s * 0.09, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(s * 0.31, -s * 0.12); g.lineTo(s * 0.4, -s * 0.09); g.lineTo(s * 0.31, -s * 0.06); g.fill();
    g.beginPath(); g.moveTo(-s * 0.22, 0); g.lineTo(-s * 0.45, -s * 0.1); g.lineTo(-s * 0.42, s * 0.04); g.lineTo(-s * 0.46, s * 0.1); g.lineTo(-s * 0.22, s * 0.06); g.fill();
    g.beginPath(); g.moveTo(-s * 0.02, -s * 0.03); g.quadraticCurveTo(s * 0.02, -s * 0.3, s * 0.14, -s * 0.36); g.quadraticCurveTo(s * 0.06, -s * 0.2, s * 0.14, -s * 0.02); g.fill();
    g.restore();
  }),

  grass: (res, p, r) => withCanvas(res, (g, s) => {
    const n = +(p.n ?? 9);
    for (let i = 0; i < n; i++) {
      const bx = s * (0.3 + r() * 0.4), h = s * (0.45 + r() * 0.5) * +(p.tall ?? 1), lean = (r() - 0.5) * s * 0.5, w = s * (0.02 + r() * 0.025);
      g.globalAlpha = 0.6 + r() * 0.4;
      g.beginPath(); g.moveTo(bx - w, s * 0.98);
      g.quadraticCurveTo(bx + lean * 0.3, s - h * 0.6, bx + lean, s * 0.98 - h);
      g.quadraticCurveTo(bx + lean * 0.3 + w, s - h * 0.6, bx + w, s * 0.98); g.fill();
    }
  }),

  pine: (res, p, r) => withCanvas(res, (g, s) => {
    g.lineCap = 'round';
    const n = +(p.n ?? 22);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, l = s * (0.25 + r() * 0.22);
      g.globalAlpha = 0.5 + r() * 0.5; g.lineWidth = Math.max(0.7, s * 0.014);
      g.beginPath(); g.moveTo(s / 2, s / 2); g.lineTo(s / 2 + Math.cos(a) * l, s / 2 + Math.sin(a) * l); g.stroke();
    }
  }),

  flower: (res, _p, r) => withCanvas(res, (g, s) => {
    const n = 5 + Math.floor(r() * 2), c = s / 2;
    for (let i = 0; i < n; i++) {
      g.save(); g.translate(c, c); g.rotate((i / n) * Math.PI * 2);
      g.globalAlpha = 0.85; g.beginPath(); g.ellipse(0, -s * 0.24, s * 0.13, s * 0.24, 0, 0, Math.PI * 2); g.fill(); g.restore();
    }
    g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 0.5;
    g.beginPath(); g.arc(c, c, s * 0.09, 0, Math.PI * 2); g.fill();
  }),

  rock: (res, p, r) => {
    const n = nz(p.seed as number, 6, 3);
    const k = 9, radii = Array.from({ length: k }, () => 0.62 + r() * 0.34);
    return fromAlpha(res, (x, y, rr) => {
      const a = (Math.atan2(y, x) / (Math.PI * 2) + 1) % 1 * k, i = Math.floor(a), f = a - i;
      const edge = radii[i] + (radii[(i + 1) % k] - radii[i]) * f;
      return smooth((edge - rr) * res / 3) * (0.55 + 0.45 * fbm(n, (x + 1) / 2, (y + 1) / 2));
    });
  },

  // palette-knife blades: long axis across the stroke, streaky paint density along it
  blade: (res, p, r) => {
    const n = 28, tab = Array.from({ length: n + 2 }, () => r());
    const th = +(p.th ?? 0.3), st = +(p.streak ?? 0.3);
    return fromAlpha(res, (x, y) => {
      if (Math.abs(x) > 0.97 || Math.abs(y) > th) return 0;
      const u = ((x + 1) / 2) * n, i = Math.floor(u), f = u - i, v = tab[i] + (tab[i + 1] - tab[i]) * smooth(f);
      return smooth(((0.97 - Math.abs(x)) * res) / 3) * smooth(((th - Math.abs(y)) * res) / 3) * (1 - st + st * v);
    });
  },
  trowel: (res, p, r) => {
    const n = 22, tab = Array.from({ length: n + 2 }, () => r());
    const st = +(p.streak ?? 0.25);
    return fromAlpha(res, (x, y) => {
      const u = (x + 1) / 2; // 0 heel … 1 point
      const half = 0.42 * Math.pow(1 - u, 0.8) * smooth(u / 0.18);
      if (Math.abs(y) > half || Math.abs(x) > 0.97) return 0;
      const k = u * n, i = Math.floor(k), f = k - i, v = tab[i] + (tab[i + 1] - tab[i]) * smooth(f);
      return smooth(((half - Math.abs(y)) * res) / 3) * (1 - st + st * v);
    });
  },
  knife: (res) => fromAlpha(res, (x, y) => {
    if (Math.abs(x) > 0.96 || Math.abs(y) > 0.3) return 0;
    return smooth((0.96 - Math.abs(x)) * res / 3) * smooth((0.3 - Math.abs(y)) * res / 3) * (0.75 + 0.25 * smooth((-y + 0.3) / 0.6));
  }),
};

// Softened tips for the colouring brush: shrunk a little, then blurred, so every edge feathers.
const softCache = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
export function softTip(tip: HTMLCanvasElement): HTMLCanvasElement {
  let c = softCache.get(tip);
  if (c) return c;
  const R = tip.width;
  c = makeCanvas(R, R);
  const g = ctx2d(c, { willReadFrequently: true });
  const k = 0.74;
  g.drawImage(tip, (R * (1 - k)) / 2, (R * (1 - k)) / 2, R * k, R * k);
  const img = g.getImageData(0, 0, R, R), d = img.data;
  const a = new Float32Array(R * R), b = new Float32Array(R * R);
  for (let i = 0; i < R * R; i++) a[i] = Math.min(255, d[i * 4 + 3] * 1.8);
  const rad = Math.max(1, Math.round(R * 0.07));
  const pass = (src: Float32Array, dst: Float32Array, horiz: boolean) => {
    for (let o = 0; o < R; o++) {
      let acc = 0;
      const at = (i: number) => (horiz ? src[o * R + clamp(i, 0, R - 1)] : src[clamp(i, 0, R - 1) * R + o]);
      for (let i = -rad; i <= rad; i++) acc += at(i);
      for (let i = 0; i < R; i++) {
        (horiz ? (dst[o * R + i] = acc / (2 * rad + 1)) : (dst[i * R + o] = acc / (2 * rad + 1)));
        acc += at(i + rad + 1) - at(i - rad);
      }
    }
  };
  for (let it = 0; it < 3; it++) { pass(a, b, true); pass(b, a, false); }
  for (let i = 0; i < R * R; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = a[i]; }
  g.putImageData(img, 0, 0);
  softCache.set(tip, c);
  return c;
}

// ---------------------------------------------------------------- the sponge's stamps (pictures)
export const STAMPS = [
  'heart', 'star', 'butterfly', 'rose', 'daisy', 'hibiscus', 'orchid', 'dandelion',
  'birch', 'ginkgo', 'monstera', 'fern', 'eucalyptus', 'bamboo', 'grass', 'wheat',
  'bee', 'ladybug', 'beetle', 'caterpillar', 'hummingbird', 'swallow', 'eagle', 'owl',
  'rabbit', 'fish', 'starfish', 'conch', 'nautilus', 'clam', 'paws', 'foot',
  'pinecone', 'acorn', 'feather',
];
/** Stamps added later: appended after every other brush so earlier brush ids stay the same. */
export const STAMPS2 = [
  'pine', 'palm', 'oakleaf', 'maple', 'cactus', 'mushroom', 'acorn2', 'blossom',
  'tulip', 'wheat2', 'dragonfly', 'ant', 'spider', 'snail', 'turtle', 'frog',
  'dolphin', 'whale', 'seahorse', 'crab', 'flamingo', 'swan', 'penguin', 'peacock',
  'deer', 'fox', 'squirrel', 'hedgehog', 'sun', 'moon', 'rose2', 'lotus',
  'sunflower', 'clover', 'ivy', 'pinecone2', 'dandelion2', 'willow', 'waterlily', 'grasshopper',
  'caterpillar2', 'bee2', 'octopus', 'jellyfish', 'pearl', 'manta', 'shark', 'lobster',
  'pelican', 'heron', 'kingfisher', 'elephant', 'bear', 'rabbit2', 'chameleon', 'koala',
  'snake', 'birdbranch', 'mountains', 'snowflake',
];
const stampImgs = new Map<string, HTMLImageElement>();
/** Fetch the stamp pictures (Studio), so the sponge has them when it is first used. */
export function loadStamps() {
  for (const n of [...STAMPS, ...STAMPS2]) {
    if (stampImgs.has(n)) continue;
    const im = new Image(); im.src = `stamps/${n}.png`; stampImgs.set(n, im);
    im.onerror = () => stampImgs.delete(n);
  }
}

// Tip cache: one bitmap per (brush tip, resolution).
const tipCache = new Map<string, HTMLCanvasElement>();
const RES = [16, 32, 64, 128, 256, 512];
export function getTip(spec: TipSpec, size: number): HTMLCanvasElement {
  const want = Math.min(512, size * 1.15);
  let res = RES[RES.length - 1];
  for (const r of RES) if (r >= want) { res = r; break; }
  // procedural detail tips look wrong when generated tiny
  if (spec.shape !== 'round' && spec.shape !== 'chisel' && spec.shape !== 'square') res = Math.max(res, 64);
  if (spec.shape === 'blade' || spec.shape === 'trowel') res = Math.max(res, 128);
  const key = JSON.stringify(spec) + '@' + res;
  let c = tipCache.get(key);
  if (!c) {
    c = TIPS[spec.shape](res, spec, rng((spec.seed as number) || 7));
    // a stamp whose picture has not arrived is not kept, so the real one is used once it has
    if (spec.shape !== 'img' || stampImgs.get(spec.name as string)?.naturalWidth) tipCache.set(key, c);
  }
  return c;
}

// ---------------------------------------------------------------- paper grains
const GRAIN_SIZE = 256;
const grainHeights = new Map<string, Float32Array>();
function equalize(a: Float32Array) {
  const idx = Array.from(a.keys()).sort((i, j) => a[i] - a[j]);
  const out = new Float32Array(a.length);
  idx.forEach((i, rank) => (out[i] = rank / (a.length - 1)));
  return out;
}
function grainHeight(tex: string): Float32Array {
  let h = grainHeights.get(tex);
  if (h) return h;
  const S = GRAIN_SIZE, a = new Float32Array(S * S);
  const r = rng(tex.length * 131 + 17);
  if (tex === 'sponge') {
    const c = cellular(S, 30, 3); for (let i = 0; i < a.length; i++) a[i] = c[i] + r() * 0.05;
  } else if (tex === 'canvas') {
    const o = octaves(32, 2, 11);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const f = (Math.PI * 2 * 32) / S;
      const w = Math.sin(x * f) * Math.sin(y * f) > 0 ? Math.abs(Math.sin(x * f)) : Math.abs(Math.sin(y * f));
      a[y * S + x] = w * 0.7 + fbm(o, x / S, y / S) * 0.3;
    }
  } else {
    // [lattice base, octaves, white-noise share] — paper tooth is fine, a few px
    const cfg: Record<string, [number, number, number]> = { paper: [32, 3, 0.3], fine: [64, 2, 0.5], rough: [16, 4, 0.2], pastel: [32, 3, 0.25], charcoal: [32, 3, 0.2] };
    const [base, n, wn] = cfg[tex] || [32, 3, 0.3];
    const o = octaves(base, n, tex.charCodeAt(0) * 7);
    const streak = new TileNoise(128, 5);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let v = fbm(o, x / S, y / S, 0.6);
      if (tex === 'charcoal') v = v * 0.6 + streak.at(x / 2, y * 0.5) * 0.4;
      a[y * S + x] = v * (1 - wn) + r() * wn;
    }
  }
  h = equalize(a);
  grainHeights.set(tex, h);
  return h;
}
const grainCache = new Map<string, HTMLCanvasElement>();
/** Grain mask whose coverage shrinks as `level` rises (0 = full coverage). */
export function getGrain(tex: string, level: number): HTMLCanvasElement {
  const q = Math.round(clamp(level) * 16) / 16;
  const key = tex + q;
  let c = grainCache.get(key);
  if (c) return c;
  const h = grainHeight(tex), S = GRAIN_SIZE;
  c = makeCanvas(S, S);
  const g = ctx2d(c), img = g.createImageData(S, S), d = img.data;
  for (let i = 0; i < h.length; i++) {
    const a = smooth((h[i] - (q * 0.85 - 0.12)) / 0.38);
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = a * 255;
  }
  g.putImageData(img, 0, 0);
  grainCache.set(key, c);
  return c;
}

// ---------------------------------------------------------------- presets
const D: Omit<Brush, 'id' | 'group' | 'tip'> = {
  size: 12, opacity: 1, flow: 1, spacing: 0.1, pSize: 0.6, pOpacity: 0.3, minSize: 0.15,
  tiltSize: 0, tiltOpacity: 0, angleMode: 'fixed', angle: 0, angleJitter: 0, roundness: 1,
  scatter: 0, count: 1, sizeJitter: 0, opacityJitter: 0, hueJitter: 0, lightJitter: 0,
  grain: null, taperStart: 0.6, taperEnd: 0.6, blend: 'source-over', wet: 0, speedThin: 0,
};
const G = (tex: string, depth: number, scale = 1, pressure = 0.5): GrainSpec => ({ tex, depth, scale, pressure });

export const BRUSHES: Brush[] = [];
let seedCounter = 100;
function add(group: number, tip: TipSpec, o: Partial<Brush>) {
  BRUSHES.push({ ...D, ...o, tip: { seed: seedCounter++, ...tip }, id: BRUSHES.length, group, sg: group });
}

// 0 · Graphite (HB → 8B, conté); charcoal moves to group 10 below
const PENCIL: Partial<Brush> = { spacing: 0.12, pSize: 0.3, pOpacity: 0.85, tiltSize: 3, tiltOpacity: 0.5, taperStart: 0.3, taperEnd: 0.3, minSize: 0.5 };
[[3, 0.55, 0.62], [4, 0.7, 0.55], [5, 0.8, 0.47], [6, 0.9, 0.4], [8, 1, 0.33]].forEach(([s, o, d]) =>
  add(0, { shape: 'round', hard: 0.75 }, { ...PENCIL, size: s, opacity: o, grain: G('paper', d, 0.6, 0.6) }));
add(0, { shape: 'round', hard: 0.9 }, { ...PENCIL, size: 2, opacity: 0.85, pSize: 0.1, grain: G('fine', 0.35, 0.5) });
add(0, { shape: 'round', hard: 0.7 }, { ...PENCIL, size: 4, opacity: 0.85, grain: G('fine', 0.45, 0.6), tiltSize: 1 });
add(0, { shape: 'grainy', dens: 0.6, hard: 0.5 }, { ...PENCIL, size: 14, opacity: 0.85, spacing: 0.1, grain: G('charcoal', 0.5, 1), angleMode: 'rand' });
add(0, { shape: 'grainy', dens: 0.85, hard: 0.6 }, { ...PENCIL, size: 18, opacity: 1, grain: G('charcoal', 0.35, 1), angleMode: 'rand' });
add(0, { shape: 'chisel', thick: 0.35 }, { ...PENCIL, size: 30, opacity: 0.8, angleMode: 'dir', angle: 90, grain: G('charcoal', 0.55, 1.2), pSize: 0.2 });
add(0, { shape: 'square', w: 0.75 }, { ...PENCIL, size: 12, opacity: 0.9, roundness: 0.6, angleMode: 'dir', angle: 90, grain: G('pastel', 0.5, 1) });
add(0, { shape: 'chisel', thick: 0.45 }, { ...PENCIL, size: 8, opacity: 0.95, angleMode: 'fixed', angle: 30, grain: G('pastel', 0.45, 0.8) });
add(0, { shape: 'round', hard: 0.4 }, { ...PENCIL, size: 26, opacity: 0.7, grain: G('paper', 0.6, 1), tiltSize: 1.5 });
add(0, { shape: 'round', hard: 0.8 }, { ...PENCIL, size: 3, opacity: 0.75, scatter: 0.12, count: 2, grain: G('paper', 0.45, 0.6) });
add(0, { shape: 'round', hard: 0.8 }, { ...PENCIL, size: 5, opacity: 0.9, grain: G('fine', 0.4, 0.5), wet: 0.05 });
add(0, { shape: 'round', hard: 0.2 }, { ...PENCIL, size: 20, opacity: 0.55, flow: 0.6, grain: G('rough', 0.45, 1.2) });
add(0, { shape: 'grainy', dens: 0.45, hard: 0.3 }, { ...PENCIL, size: 40, opacity: 0.6, flow: 0.5, grain: G('charcoal', 0.4, 1.5), angleMode: 'rand' });

// 1 · Inks & calligraphy
const INK: Partial<Brush> = { spacing: 0.04, opacity: 1, pOpacity: 0 };
add(1, { shape: 'round', hard: 1 }, { ...INK, size: 4, pSize: 0, taperStart: 0, taperEnd: 0 });
add(1, { shape: 'round', hard: 1 }, { ...INK, size: 6, pSize: 0.9, minSize: 0.08, taperStart: 1, taperEnd: 1, speedThin: 0.4 });
add(1, { shape: 'round', hard: 1 }, { ...INK, size: 2, pSize: 0.2, taperStart: 0.2, taperEnd: 0.2 });
add(1, { shape: 'round', hard: 0.95 }, { ...INK, size: 3, opacity: 0.9, flow: 0.85, pSize: 0.15, grain: G('fine', 0.18, 0.4) });
add(1, { shape: 'round', hard: 1 }, { ...INK, size: 5, pSize: 0.3 });
add(1, { shape: 'round', hard: 1 }, { ...INK, size: 9, pSize: 1, minSize: 0.04, taperStart: 1.4, taperEnd: 1.4, speedThin: 0.6 });
add(1, { shape: 'round', hard: 0.9 }, { ...INK, size: 16, pSize: 1, minSize: 0.05, taperStart: 1.6, taperEnd: 1.8, speedThin: 0.5 });
add(1, { shape: 'bristle', n: 60, dot: 0.06 }, { ...INK, size: 26, pSize: 1, minSize: 0.1, spacing: 0.03, angleMode: 'dir', taperStart: 1, taperEnd: 1.2, wet: 0.1 });
add(1, { shape: 'bristle', n: 26, flat: 1, dot: 0.04 }, { ...INK, size: 24, pSize: 0.6, spacing: 0.025, angleMode: 'dir', angle: 90, grain: G('rough', 0.35, 1) });
[30, 45, 60].forEach((a) => add(1, { shape: 'chisel', thick: 0.14 }, { ...INK, size: 22, pSize: 0.2, minSize: 0.7, spacing: 0.02, angleMode: 'fixed', angle: a, taperStart: 0, taperEnd: 0 }));
add(1, { shape: 'chisel', thick: 0.12 }, { ...INK, size: 48, pSize: 0.15, minSize: 0.8, spacing: 0.015, angle: 38, taperStart: 0, taperEnd: 0 });
add(1, { shape: 'chisel', thick: 0.35 }, { ...INK, size: 24, opacity: 0.7, pSize: 0, spacing: 0.03, angle: 45, blend: 'multiply', taperStart: 0, taperEnd: 0 });
add(1, { shape: 'round', hard: 0.85 }, { ...INK, size: 14, opacity: 0.6, pSize: 0.1, blend: 'multiply', taperStart: 0, taperEnd: 0 });
add(1, { shape: 'splatter', n: 40, big: 0.12 }, { ...INK, size: 60, spacing: 0.9, angleMode: 'rand', sizeJitter: 0.5, pSize: 0.3, taperStart: 0, taperEnd: 0 });

// 2 · Watercolour
const WC: Partial<Brush> = { blend: 'multiply', opacity: 0.6, flow: 0.22, spacing: 0.06, pSize: 0.5, pOpacity: 0.6, angleMode: 'rand', taperStart: 0.4, taperEnd: 0.4 };
add(2, { shape: 'water' }, { ...WC, size: 40 });
add(2, { shape: 'water', inner: 0.35 }, { ...WC, size: 50, roundness: 0.45, angleMode: 'dir', angle: 90 });
add(2, { shape: 'round', hard: 0 }, { ...WC, size: 140, flow: 0.07, opacity: 0.5 });
add(2, { shape: 'water', inner: 0.2, rim: 1 }, { ...WC, size: 46, flow: 0.18 });
add(2, { shape: 'cloud' }, { ...WC, size: 70, flow: 0.18, scatter: 0.15, sizeJitter: 0.3 });
add(2, { shape: 'water' }, { ...WC, size: 44, grain: G('sponge', 0.3, 1.2, 0.2) });
add(2, { shape: 'splatter', n: 30, big: 0.1 }, { ...WC, size: 80, flow: 0.7, spacing: 1, scatter: 0.4, sizeJitter: 0.5 });
add(2, { shape: 'bristle', n: 40, dot: 0.06 }, { ...WC, size: 36, flow: 0.4, spacing: 0.05, angleMode: 'dir', grain: G('rough', 0.55, 1.4, 0.3) });
add(2, { shape: 'round', hard: 0.2 }, { ...WC, size: 60, flow: 0.06, opacity: 0.35 });
add(2, { shape: 'water', inner: 0.5 }, { ...WC, size: 54, taperEnd: 3, pOpacity: 1 });
add(2, { shape: 'sponge', cells: 9 }, { ...WC, size: 50, flow: 0.25, grain: G('sponge', 0.3, 0.7, 0) });
add(2, { shape: 'water' }, { ...WC, size: 10, flow: 0.35, pSize: 0.8 });
add(2, { shape: 'cloud' }, { ...WC, size: 90, flow: 0.12, scatter: 0.35, sizeJitter: 0.4, opacityJitter: 0.4 });

// 3 · Oil & acrylic
const OIL: Partial<Brush> = { opacity: 1, flow: 0.9, spacing: 0.05, pSize: 0.4, pOpacity: 0.4, angleMode: 'dir', wet: 0.45, taperStart: 0.3, taperEnd: 0.3 };
add(3, { shape: 'bristle', n: 50 }, { ...OIL, size: 26 });
add(3, { shape: 'bristle', n: 34, flat: 1, dot: 0.05 }, { ...OIL, size: 34, angle: 90 });
add(3, { shape: 'bristle', n: 50, dot: 0.06 }, { ...OIL, size: 30, roundness: 0.7, angle: 90 });
add(3, { shape: 'bristle', n: 60, dot: 0.08 }, { ...OIL, size: 32, wet: 0.6, grain: G('canvas', 0.3, 1, 0.3) });
add(3, { shape: 'knife' }, { ...OIL, size: 40, angle: 90, spacing: 0.03, wet: 0.7, pSize: 0.2 });
add(3, { shape: 'bristle', n: 30, flat: 1, dot: 0.04 }, { ...OIL, size: 30, angle: 90, wet: 0.2, grain: G('rough', 0.5, 1.2, 0.4) });
add(3, { shape: 'round', hard: 0.5 }, { ...OIL, size: 30, wet: 0.85, flow: 0.5 });
add(3, { shape: 'chisel', thick: 0.45 }, { ...OIL, size: 26, angle: 90, wet: 0.3 });
add(3, { shape: 'bristle', n: 40, fan: 1, dot: 0.03 }, { ...OIL, size: 40, wet: 0.35, angle: 0 });
add(3, { shape: 'noiseTip', base: 6 }, { ...OIL, size: 36, wet: 0.5, angleMode: 'rand', flow: 0.6 });
add(3, { shape: 'round', hard: 0.85 }, { ...OIL, size: 20, wet: 0.4, grain: G('canvas', 0.2, 0.8, 0.3) });
add(3, { shape: 'round', hard: 0.9 }, { ...OIL, size: 4, pSize: 1, minSize: 0.1, wet: 0.3, taperStart: 1, taperEnd: 1 });

// 4 · Pastels & crayons
const PAS: Partial<Brush> = { opacity: 0.95, flow: 0.8, spacing: 0.08, pSize: 0.3, pOpacity: 0.7, angleMode: 'rand', tiltSize: 1.5, taperStart: 0.2, taperEnd: 0.2 };
add(4, { shape: 'pastel' }, { ...PAS, size: 22, grain: G('pastel', 0.55, 1, 0.5) });
add(4, { shape: 'square', w: 0.8 }, { ...PAS, size: 12, roundness: 0.7, grain: G('pastel', 0.5, 0.8, 0.5) });
add(4, { shape: 'pastel' }, { ...PAS, size: 18, opacity: 0.9, grain: G('rough', 0.6, 1.2, 0.5) });
add(4, { shape: 'pastel' }, { ...PAS, size: 16, wet: 0.2, grain: G('paper', 0.35, 1, 0.4) });
add(4, { shape: 'round', hard: 0.7 }, { ...PAS, size: 10, grain: G('fine', 0.55, 0.7, 0.6) });
add(4, { shape: 'chisel', thick: 0.3 }, { ...PAS, size: 40, angleMode: 'dir', angle: 90, grain: G('pastel', 0.55, 1.3, 0.4) });
add(4, { shape: 'round', hard: 0.75 }, { ...PAS, size: 6, grain: G('pastel', 0.45, 0.6, 0.6) });
add(4, { shape: 'pastel' }, { ...PAS, size: 50, grain: G('rough', 0.55, 2, 0.4) });
add(4, { shape: 'grainy', dens: 0.7 }, { ...PAS, size: 24, grain: G('charcoal', 0.45, 1.2, 0.5) });
add(4, { shape: 'round', hard: 0.3 }, { ...PAS, size: 30, flow: 0.4, grain: G('pastel', 0.4, 1, 0.5) });

// 5 · Airbrush & spray
const AIR: Partial<Brush> = { opacity: 1, spacing: 0.08, pSize: 0.2, pOpacity: 0.9, taperStart: 0, taperEnd: 0 };
add(5, { shape: 'round', hard: 0 }, { ...AIR, size: 80, flow: 0.08 });
add(5, { shape: 'round', hard: 0.45 }, { ...AIR, size: 50, flow: 0.15 });
add(5, { shape: 'round', hard: 0.85 }, { ...AIR, size: 30, flow: 0.2 });
add(5, { shape: 'spray', n: 400, dot: 0.006 }, { ...AIR, size: 60, flow: 0.4, spacing: 0.15, angleMode: 'rand' });
add(5, { shape: 'spray', n: 160, dot: 0.018 }, { ...AIR, size: 80, flow: 0.5, spacing: 0.2, angleMode: 'rand' });
add(5, { shape: 'spray', n: 900, dot: 0.005 }, { ...AIR, size: 70, flow: 0.25, spacing: 0.12, angleMode: 'rand' });
add(5, { shape: 'splatter', n: 60, big: 0.05, spread: 1 }, { ...AIR, size: 90, flow: 0.8, spacing: 0.6, angleMode: 'rand', scatter: 0.3 });
add(5, { shape: 'round', hard: 0 }, { ...AIR, size: 300, flow: 0.05 });
add(5, { shape: 'round', hard: 0.97 }, { ...AIR, size: 40, flow: 0.12 });
add(5, { shape: 'spray', n: 60, dot: 0.02 }, { ...AIR, size: 70, flow: 0.7, spacing: 0.4, angleMode: 'rand' });
add(5, { shape: 'cloud' }, { ...AIR, size: 120, flow: 0.06, angleMode: 'rand', scatter: 0.2 });
add(5, { shape: 'round', hard: 0.1 }, { ...AIR, size: 60, flow: 0.12, pSize: 0, pOpacity: 1 });

// 6 · Textures
const TEX: Partial<Brush> = { opacity: 1, flow: 0.8, spacing: 0.25, pSize: 0.3, pOpacity: 0.6, angleMode: 'rand', taperStart: 0, taperEnd: 0 };
add(6, { shape: 'noiseTip', base: 10 }, { ...TEX, size: 40 });
add(6, { shape: 'weave', f: 9 }, { ...TEX, size: 50, angleMode: 'fixed' });
add(6, { shape: 'round', hard: 0.5 }, { ...TEX, size: 50, spacing: 0.1, grain: G('paper', 0.7, 1.5, 0.3) });
add(6, { shape: 'sponge', cells: 7 }, { ...TEX, size: 50 });
add(6, { shape: 'sponge', cells: 4 }, { ...TEX, size: 70, sizeJitter: 0.3 });
add(6, { shape: 'halftone', f: 6 }, { ...TEX, size: 60, angleMode: 'fixed', spacing: 0.4 });
add(6, { shape: 'hatch', f: 6, cross: 1 }, { ...TEX, size: 50, angleMode: 'fixed', angle: 45 });
add(6, { shape: 'hatch', f: 5 }, { ...TEX, size: 50, angleMode: 'fixed', angle: 45, spacing: 0.15 });
add(6, { shape: 'round', hard: 0.6 }, { ...TEX, size: 40, spacing: 0.1, grain: G('fine', 0.75, 1, 0.2) });
add(6, { shape: 'splatter', n: 50, big: 0.03, spread: 0.5 }, { ...TEX, size: 50, spacing: 0.35 });
add(6, { shape: 'weave', f: 5 }, { ...TEX, size: 60, angleMode: 'fixed', grain: G('rough', 0.3, 1) });
add(6, { shape: 'hair', n: 30 }, { ...TEX, size: 30, angleMode: 'dir', spacing: 0.15 });
add(6, { shape: 'hair', n: 6, w: 0.01 }, { ...TEX, size: 40, angleMode: 'dir', spacing: 0.3, scatter: 0.2 });
add(6, { shape: 'rock' }, { ...TEX, size: 50, flow: 0.5, scatter: 0.2, grain: G('rough', 0.4, 1) });

// 7 · Nature
const NAT: Partial<Brush> = { opacity: 1, flow: 1, spacing: 0.35, pSize: 0.4, pOpacity: 0.3, angleMode: 'rand', sizeJitter: 0.35, scatter: 0.4, hueJitter: 10, lightJitter: 0.18, taperStart: 0, taperEnd: 0 };
add(7, { shape: 'grass', n: 9 }, { ...NAT, size: 50, angleMode: 'fixed', angleJitter: 14, spacing: 0.25 });
add(7, { shape: 'grass', n: 6, tall: 1.4 }, { ...NAT, size: 80, angleMode: 'fixed', angleJitter: 10, spacing: 0.2 });
add(7, { shape: 'leaf' }, { ...NAT, size: 30, scatter: 1, spacing: 0.5 });
add(7, { shape: 'leaf', n: 14 }, { ...NAT, size: 60, scatter: 0.5 });
add(7, { shape: 'cloud' }, { ...NAT, size: 90, flow: 0.35, spacing: 0.15, hueJitter: 0, lightJitter: 0.05 });
add(7, { shape: 'cloud' }, { ...NAT, size: 160, flow: 0.25, spacing: 0.12, hueJitter: 0, lightJitter: 0.08, scatter: 0.3 });
add(7, { shape: 'rock' }, { ...NAT, size: 50, spacing: 0.6, hueJitter: 4 });
add(7, { shape: 'splatter', n: 25, big: 0.07, spread: 0.8, drops: 0 }, { ...NAT, size: 50, spacing: 0.4, hueJitter: 4 });
add(7, { shape: 'hair', n: 28 }, { ...NAT, size: 40, angleMode: 'fixed', angle: 90, angleJitter: 4, spacing: 0.15, scatter: 0.1, grain: G('rough', 0.3, 1) });
add(7, { shape: 'ring' }, { ...NAT, size: 40, roundness: 0.35, angleMode: 'fixed', spacing: 0.5, scatter: 0.5, hueJitter: 0 });
add(7, { shape: 'round', hard: 0.4 }, { ...NAT, size: 12, scatter: 2, spacing: 0.6, count: 2, sizeJitter: 0.7, hueJitter: 0, lightJitter: 0.05 });
add(7, { shape: 'hair', n: 8, w: 0.006 }, { ...NAT, size: 60, angleMode: 'fixed', angle: 75, angleJitter: 3, scatter: 1, spacing: 0.4, hueJitter: 0 });
add(7, { shape: 'flower' }, { ...NAT, size: 30, scatter: 1, spacing: 0.7, hueJitter: 25 });
add(7, { shape: 'pine', n: 26 }, { ...NAT, size: 40, scatter: 0.4, spacing: 0.3 });
add(7, { shape: 'sponge', cells: 10 }, { ...NAT, size: 30, scatter: 0.6, spacing: 0.25, count: 2 });
add(7, { shape: 'spray', n: 500, dot: 0.006 }, { ...NAT, size: 50, spacing: 0.2, hueJitter: 3, scatter: 0.1 });

// 8 · Technical (constant width)
const TEC: Partial<Brush> = { opacity: 1, flow: 1, spacing: 0.05, pSize: 0, pOpacity: 0, taperStart: 0, taperEnd: 0 };
[1, 2, 4, 8, 16].forEach((s) => add(8, { shape: 'round', hard: 1 }, { ...TEC, size: s }));
add(8, { shape: 'square', w: 0.92 }, { ...TEC, size: 10 });
add(8, { shape: 'chisel', thick: 0.5 }, { ...TEC, size: 10, angleMode: 'dir', spacing: 1.6 });
add(8, { shape: 'round', hard: 1 }, { ...TEC, size: 6, spacing: 2 });
add(8, { shape: 'round', hard: 0.95 }, { ...TEC, size: 10, opacity: 0.55, blend: 'multiply' });
add(8, { shape: 'round', hard: 1 }, { ...TEC, size: 1.5, opacity: 0.7 });
add(8, { shape: 'round', hard: 1 }, { ...TEC, size: 6, pSize: 0.15 });
add(8, { shape: 'round', hard: 1 }, { ...TEC, size: 3, spacing: 0.03 });

// 9 · Effects
const FX: Partial<Brush> = { opacity: 1, spacing: 0.1, pSize: 0.4, pOpacity: 0.5, taperStart: 0, taperEnd: 0 };
add(9, { shape: 'round', hard: 0 }, { ...FX, size: 60, flow: 0.12, blend: 'lighter' });
add(9, { shape: 'glow' }, { ...FX, size: 30, flow: 0.4, blend: 'lighter', spacing: 0.06 });
add(9, { shape: 'star', n: 5 }, { ...FX, size: 30, flow: 1, spacing: 1.2, angleMode: 'rand', sizeJitter: 0.6, scatter: 1 });
add(9, { shape: 'sparkle' }, { ...FX, size: 40, flow: 1, spacing: 1.4, sizeJitter: 0.7, scatter: 1.2, blend: 'lighter', angleJitter: 20, angleMode: 'fixed' });
add(9, { shape: 'ring' }, { ...FX, size: 50, flow: 0.5, spacing: 0.8, scatter: 1.5, sizeJitter: 0.6, opacityJitter: 0.5, blend: 'lighter' });
add(9, { shape: 'spray', n: 120, dot: 0.012 }, { ...FX, size: 60, flow: 0.9, spacing: 0.3, blend: 'lighter', angleMode: 'rand', hueJitter: 15 });
add(9, { shape: 'glow' }, { ...FX, size: 14, flow: 0.5, blend: 'lighter', spacing: 0.05, pSize: 0.7 });
add(9, { shape: 'cloud' }, { ...FX, size: 60, flow: 0.25, blend: 'lighter', angleMode: 'rand', scatter: 0.3, hueJitter: 18, lightJitter: 0.2 });
add(9, { shape: 'star', n: 6, inner: 0.25 }, { ...FX, size: 26, flow: 1, spacing: 1.5, angleMode: 'rand', sizeJitter: 0.6, scatter: 1.5, lightJitter: 0.2 });
add(9, { shape: 'square', w: 0.6 }, { ...FX, size: 14, flow: 1, spacing: 1, angleMode: 'rand', scatter: 2.5, count: 2, sizeJitter: 0.5, hueJitter: 180 });
add(9, { shape: 'cloud' }, { ...FX, size: 100, flow: 0.12, angleMode: 'rand', scatter: 0.3, sizeJitter: 0.4 });
add(9, { shape: 'sparkle' }, { ...FX, size: 16, flow: 0.9, spacing: 0.9, scatter: 2, sizeJitter: 0.8, count: 2, blend: 'lighter', angleMode: 'rand' });

// Stamps for the sponge: leaves, grass, flowers and pines move from nature to the sponge's own list
BRUSHES.forEach((b) => { if (b.group === 7 && ['leaf', 'grass', 'flower', 'pine'].includes(b.tip.shape)) b.sg = 6; });
// Charcoal has its own list: the charcoal grains and the charcoal chisel leave the graphite pencils
BRUSHES.forEach((b) => { if (b.group === 0 && b.grain?.tex === 'charcoal') b.sg = 10; });
// Appended at the end so the ids of the brushes above stay as they were
add(6, { shape: 'bird' }, { ...TEX, size: 46, spacing: 0.7, angleMode: 'rand', scatter: 0.9, sizeJitter: 0.25 });
add(6, { shape: 'bird', tilt: 180 }, { ...TEX, size: 36, spacing: 0.9, angleMode: 'rand', scatter: 1.2, sizeJitter: 0.3 });
add(6, { shape: 'star', n: 5, inner: 0.45 }, { ...TEX, size: 26, spacing: 0.8, angleMode: 'rand', scatter: 0.8, sizeJitter: 0.3 });
add(6, { shape: 'star', n: 4, inner: 0.5 }, { ...TEX, size: 20, spacing: 1, angleMode: 'rand', scatter: 1, sizeJitter: 0.4 });
add(6, { shape: 'leaf', n: 1 }, { ...TEX, size: 28, spacing: 0.9, angleMode: 'rand', scatter: 0.8, sizeJitter: 0.3 });
add(6, { shape: 'flower' }, { ...TEX, size: 30, spacing: 0.9, angleMode: 'rand', scatter: 0.9, sizeJitter: 0.3 });
// 11 · the sponge's stamps: scattered along the stroke, each a little bigger or smaller, turned and lighter or darker
const STAMP: Partial<Brush> = { opacity: 1, flow: 1, spacing: 1.05, pSize: 0, pOpacity: 0, minSize: 1, angleMode: 'rand', sizeJitter: 0.55, opacityJitter: 0.55, scatter: 0.9, taperStart: 0, taperEnd: 0 };
for (const name of STAMPS) add(11, { shape: 'img', name }, { ...STAMP, size: 40 });
// 12 · felt-tip markers: even ink, overlaps darken
const MK: Partial<Brush> = { opacity: 1, flow: 1, spacing: 0.06, pSize: 0.08, pOpacity: 0, minSize: 0.85, taperStart: 0, taperEnd: 0 };
add(12, { shape: 'round', hard: 0.92 }, { ...MK, size: 2 });
add(12, { shape: 'round', hard: 0.9 }, { ...MK, size: 5 });
add(12, { shape: 'round', hard: 0.88 }, { ...MK, size: 10 });
add(12, { shape: 'round', hard: 0.85 }, { ...MK, size: 18, opacity: 0.85, blend: 'multiply' });
add(12, { shape: 'chisel', thick: 0.32 }, { ...MK, size: 16, angleMode: 'fixed', angle: 40 });
add(12, { shape: 'chisel', thick: 0.3 }, { ...MK, size: 26, opacity: 0.45, blend: 'multiply', angleMode: 'fixed', angle: 40 });
add(12, { shape: 'round', hard: 0.95 }, { ...MK, size: 9, pSize: 0.85, minSize: 0.2, taperStart: 0.5, taperEnd: 0.7, speedThin: 0.5 });
add(12, { shape: 'square', w: 0.9 }, { ...MK, size: 14, angleMode: 'fixed', angle: 0, opacity: 0.9 });
add(12, { shape: 'round', hard: 0.7 }, { ...MK, size: 24, opacity: 0.6, blend: 'multiply', grain: G('fine', 0.25, 0.5, 0.2) });
add(12, { shape: 'round', hard: 0.9 }, { ...MK, size: 7, spacing: 1.8 });
for (const name of STAMPS2) add(11, { shape: 'img', name }, { ...STAMP, size: 40 });

// 13 · Studio's additions (orders v8, ch. 3), appended so every brush above keeps its number. Sketch never lists
// group 13 (its families are 0 to 9).
// (their seeds are their own, so the knives defined below keep the seeds they always had)
const ADD = (tip: TipSpec, o: Partial<Brush>) => { const k = seedCounter; add(13, { seed: 5000 + BRUSHES.length, ...tip }, o); seedCounter = k; return BRUSHES.length - 1; };
/** The brushes added by the orders, by name; their numbers follow the last stamp. */
export const NEW = {
  // the pencil: hatching, parallel lines at one fixed slant
  hatch: ADD({ shape: 'hatch', f: 5 }, { ...PENCIL, size: 22, opacity: 0.9, spacing: 0.08, angleMode: 'fixed', angle: 45, tiltSize: 0, tiltOpacity: 0, grain: G('paper', 0.35, 0.7, 0.5) }),
  // the pastel: coarse chalk (large gaps), wax chalk (very fine ones)
  chalkCoarse: ADD({ shape: 'pastel' }, { ...PAS, size: 28, opacity: 0.95, grain: G('rough', 0.85, 2.4, 0.35) }),
  chalkWax: ADD({ shape: 'pastel' }, { ...PAS, size: 18, opacity: 1, flow: 0.95, grain: G('fine', 0.32, 0.45, 0.6), wet: 0.08 }),
  // the paint brush: a filbert (almond) of hair, and wet on wet
  almond: ADD({ shape: 'bristle', n: 64, dot: 0.06 }, { ...OIL, size: 32, roundness: 0.8, angle: 90, spacing: 0.02, taperStart: 0.8, taperEnd: 1.1, wet: 0.12 }),
  wetOnWet: ADD({ shape: 'water', inner: 0.3 }, { ...WC, size: 56, flow: 0.2, wet: 0.6, scatter: 0.12, sizeJitter: 0.2 }),
  // the airbrush: a toothbrush flicked with the thumb, fine drops thrown one way
  toothbrush: ADD({ shape: 'spray', n: 280, dot: 0.016 }, { ...AIR, size: 70, flow: 1, spacing: 0.3, roundness: 0.45, angleMode: 'dir', angle: 0, scatter: 0.15 }),
  // the charcoal: vine (light), and charcoal dust
  vine: ADD({ shape: 'grainy', dens: 0.4, hard: 0.4 }, { ...PENCIL, size: 14, opacity: 0.55, spacing: 0.1, grain: G('charcoal', 0.6, 1.1), angleMode: 'rand' }),
  dust: ADD({ shape: 'cloud' }, { ...PENCIL, size: 60, opacity: 0.5, flow: 0.18, spacing: 0.12, pSize: 0.2, scatter: 0.25, sizeJitter: 0.3, grain: G('charcoal', 0.55, 1.6), angleMode: 'rand', taperStart: 0, taperEnd: 0 }),
  // the blender: a finger (soft edges, a dark middle), a tissue (lifts colour, lighter), water (spreads, leaves blooms);
  // each smooth and coarse
  fingerSoft: ADD({ shape: 'round', hard: 0.15 }, { size: 40, flow: 1, spacing: 0.06 }),
  fingerCoarse: ADD({ shape: 'grainy', dens: 0.7, hard: 0.3 }, { size: 40, flow: 1, spacing: 0.06, grain: G('paper', 0.5, 1) }),
  tissueSoft: ADD({ shape: 'round', hard: 0 }, { size: 60, flow: 1, spacing: 0.06, lift: 0.1 }),
  tissueCoarse: ADD({ shape: 'sponge', cells: 8 }, { size: 60, flow: 1, spacing: 0.06, lift: 0.14, angleMode: 'rand' }),
  waterSoft: ADD({ shape: 'water' }, { size: 56, flow: 1, spacing: 0.06, angleMode: 'rand', sizeJitter: 0.15 }),
  waterCoarse: ADD({ shape: 'water', inner: 0.2, rim: 1 }, { size: 56, flow: 1, spacing: 0.06, angleMode: 'rand', sizeJitter: 0.35, lift: 0.04 }),
  // the eraser: hard, soft, chisel, square, grainy, watery
  eHard: ADD({ shape: 'round', hard: 1 }, { size: 30, spacing: 0.05, pSize: 0, pOpacity: 0, taperStart: 0, taperEnd: 0 }),
  eSoft: ADD({ shape: 'round', hard: 0 }, { size: 60, flow: 0.5, spacing: 0.06, pSize: 0, pOpacity: 0.4, taperStart: 0, taperEnd: 0 }),
  eChisel: ADD({ shape: 'chisel', thick: 0.3 }, { size: 36, spacing: 0.04, angleMode: 'fixed', angle: 45, pSize: 0, pOpacity: 0, taperStart: 0, taperEnd: 0 }),
  eSquare: ADD({ shape: 'square', w: 0.92 }, { size: 30, spacing: 0.05, angleMode: 'fixed', angle: 0, pSize: 0, pOpacity: 0, taperStart: 0, taperEnd: 0 }),
  eGrainy: ADD({ shape: 'grainy', dens: 0.6, hard: 0.5 }, { size: 40, spacing: 0.08, angleMode: 'rand', grain: G('rough', 0.6, 1.4, 0.3), pSize: 0, taperStart: 0, taperEnd: 0 }),
  eWatery: ADD({ shape: 'water', inner: 0.3 }, { size: 50, flow: 0.35, spacing: 0.06, angleMode: 'rand', pSize: 0, pOpacity: 0.5, taperStart: 0, taperEnd: 0 }),
};
export const GROUP_COUNT = 10;
/** The family a brush belongs to in the app in use: Studio's own split, or Sketch's original groups. */
export const fam = (b: Brush) => (STUDIO ? b.sg ?? b.group : b.group);
export const brushesIn = (g: number) => BRUSHES.filter((b) => fam(b) === g);
/** Each tool keeps the brush families that belong to it (all of them for the eraser and the stump). */
// Each tool keeps its own families. The pen has no brushes: its width and nib are set by the knobs and presets.
// The geometric lines and shapes live under the ruler, so the technical group (8) stays with the eraser and stump only.
/** Studio (orders v8, ch. 3): each tool lists its own brushes by number, no brush in two tools. Nothing is deleted:
 *  a brush taken out of a list keeps its definition above. */
const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const STAMP_IDS = () => BRUSHES.filter((b) => b.group === 11).map((b) => b.id);
export const TOOL_BRUSHES: Record<string, number[]> = {
  pen: [],
  brush: [0, 1, 2, 3, 4, 5, 12, 13, NEW.hatch],
  marker: span(175, 182),
  pastel: [58, 59, 60, 61, 63, 65, 66, NEW.chalkCoarse, NEW.chalkWax],
  paint: [33, 34, 35, 36, 37, 38, 40, 41, 42, 44, 45, 46, 47, 48, 49, 51, 52, 53, 54, 55, 56, 57, NEW.almond, NEW.wetOnWet],
  airbrush: [...span(68, 79), NEW.toothbrush],
  charcoal: [7, 8, 9, 16, 10, 11, NEW.vine, NEW.dust],
  smudge: [NEW.fingerSoft, NEW.fingerCoarse, NEW.tissueSoft, NEW.tissueCoarse, NEW.waterSoft, NEW.waterCoarse],
  eraser: [NEW.eHard, NEW.eSoft, NEW.eChisel, NEW.eSquare, NEW.eGrainy, NEW.eWatery],
  // the stamps, then the textures, grasses, leaves, flowers, pines, birds and stars of family 6
  sponge: [...STAMP_IDS(), ...span(80, 97), 106, 107, ...span(134, 139)],
  ruler: [], cutter: [],
};
/** The brushes a tool lists: Studio's own lists, or Sketch's families. */
export const toolBrushes = (t: string): Brush[] => (STUDIO ? (TOOL_BRUSHES[t] ?? []).map((i) => BRUSHES[i]) : BRUSHES.filter((b) => (TOOL_GROUPS[t] ?? []).includes(b.group)));
export const toolHas = (t: string, id: number) => (STUDIO ? (TOOL_BRUSHES[t] ?? []).includes(id) : true);
export const TOOL_GROUPS: Record<string, number[]> = {
  brush: [0], pastel: [4], charcoal: [10], pen: [], paint: [2, 3, 7], airbrush: [5, 9], sponge: [11], marker: [12],
  smudge: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], eraser: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
};

// ---------------------------------------------------------------- palette knives (Studio)
const KN: Partial<Brush> = { opacity: 1, flow: 0.6, spacing: 0.05, pSize: 0.15, pOpacity: 0.2, minSize: 0.6, angleMode: 'dir', angle: 90, taperStart: 0, taperEnd: 0, wet: 0.18 };
const knifeBrush = (tip: TipSpec, o: Partial<Brush>): Brush => ({ ...D, ...KN, ...o, tip: { seed: seedCounter++, ...tip }, id: 0, group: -1 });
export const KNIVES: Brush[] = [
  knifeBrush({ shape: 'blade', th: 0.24, streak: 0.32 }, { size: 36 }),
  knifeBrush({ shape: 'blade', th: 0.42, streak: 0.22 }, { size: 16 }),
  knifeBrush({ shape: 'trowel', streak: 0.3 }, { size: 34, angle: 70 }),
  knifeBrush({ shape: 'blade', th: 0.3, streak: 0.75 }, { size: 32, flow: 0.8, grain: G('rough', 0.42, 1, 0.3), wet: 0.08 }),
  knifeBrush({ shape: 'blade', th: 0.4, streak: 0.18 }, { size: 46, flow: 1, wet: 0.3 }),
];
// the twenty marks of real knife strokes, laid along the path
for (let i = 0; i < 20; i++) KNIVES.push(knifeBrush({ shape: 'blade', th: 0.3, streak: 0.3 }, { size: 70, ribbon: i, wet: 0 }));
// orders v8, ch. 3: a scraping knife (takes the paint and its body away) and a pushing knife (moves the paint that is
// there, adding none)
KNIVES.push(knifeBrush({ shape: 'blade', th: 0.3, streak: 0.4 }, { size: 40, flow: 1, knifeMode: 'scrape', wet: 0 }));
KNIVES.push(knifeBrush({ shape: 'blade', th: 0.36, streak: 0.2 }, { size: 40, flow: 1, knifeMode: 'push', wet: 0 }));
KNIVES.forEach((b, i) => (b.id = i));
/** Height of the paint ridge the knife leaves, in document px. */
export const knifeRelief = (size: number) => clamp(size * 0.09, 1.6, 9);

// ---------------------------------------------------------------- the roller's units (Studio, orders v8 ch. 4)
/** The artist's fifty ornament units, black on transparent, as given (public-studio/units): floral, rosettes, tiles. */
const nn = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}-${String(i + 1).padStart(2, '0')}`);
// then the artist's sixty-four Sadu tiles (four sheets of sixteen, art/icons-v3/sadu-*.png), their own part of the list
export const UNITS = [...nn('floral', 9), ...nn('rosette', 9), ...nn('tile-a', 16), ...nn('tile-b', 16), ...nn('sadu-a', 16), ...nn('sadu-b', 16), ...nn('sadu-c', 16), ...nn('sadu-d', 16)];
/** The parts of the roller's list, in order: floral, rosettes, tiles, Sadu (first and last+1 index). */
export const UNIT_PARTS: [number, number][] = [[0, 9], [9, 18], [18, 50], [50, 114]];
const unitImgs = new Map<string, HTMLImageElement>();
export function loadUnits() {
  for (const n of UNITS) {
    if (unitImgs.has(n)) continue;
    const im = new Image(); im.src = `units/${n}.png`; unitImgs.set(n, im);
    im.onerror = () => unitImgs.delete(n);
  }
}
/** The unit's picture once it has loaded (null before). */
export function unitImg(name: string): HTMLImageElement | null {
  const im = unitImgs.get(name);
  return im && im.complete && im.naturalWidth ? im : null;
}
/** One roller "brush" per unit: the index is the unit. */
export const ROLLERS: Brush[] = UNITS.map((name, i) => ({ ...D, spacing: 1, pSize: 0, pOpacity: 0, taperStart: 0, taperEnd: 0, tip: { shape: 'unit', name, seed: 1 }, id: i, group: -1 }));

// ---------------------------------------------------------------- calligraphy pen (Studio)
export interface PenOpts { preset: number; angle: number; tilt: number }
export const PEN_PRESETS: PenOpts[] = [
  { preset: 0, angle: 12, tilt: 0.05 },  // free calligraphy: nib almost horizontal
  { preset: 1, angle: 0, tilt: 0 },      // round nib
  { preset: 2, angle: 45, tilt: 0.25 },  // hand lettering: angle and slant adjustable
];
export const PEN_BRUSH: Brush = { ...D, size: 14, pSize: 0, pOpacity: 0, taperStart: 0, taperEnd: 0, tip: { shape: 'round', hard: 1, seed: 1 }, id: 0, group: -1 };
