// Stroke engine: path conditioning (smooth.ts) → spaced dabs / pen nib / knife → stroke buffer.
import { Brush, getTip, getGrain, softTip, knifeRelief, PenOpts, unitImg } from './brushes';
import { LivePath, fitStroke, smoothAmount, SPt } from './smooth';
import { RibbonWalker, ribbonTex, ribbonPreview } from './ribbon';
import { buildBand, bandMesh, drawBand } from './rollerband';
import { Doc, Layer, History, pixelCmd } from './doc';
import type { Shield } from './shield';
import { RGB, rgbStr, clamp, lerp, makeCanvas, ctx2d, Rect, emptyRect, rectUnionPt, clipRect, rectUnion, rgbToHsv, hsvToRgb, rng } from './util';

export type Tool = 'pen' | 'brush' | 'paint' | 'knife' | 'airbrush' | 'sponge' | 'pastel' | 'charcoal' | 'marker' | 'smudge' | 'eraser' | 'cutter' | 'ruler' | 'roller';

export interface InPt { x: number; y: number; p: number; tilt: number; az: number; t: number }
type Pt = SPt;

// ---------------------------------------------------------------- dab painter (shared with previews)
const scratch = makeCanvas(64, 64);
const sctx = ctx2d(scratch);
// keyed by the tip itself, so a stamp drawn before its picture arrived is not reused once it has
const tintCache = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>();

function tinted(tip: HTMLCanvasElement, _tipKey: string, color: string) {
  let m = tintCache.get(tip);
  if (!m) { m = new Map(); tintCache.set(tip, m); }
  let c = m.get(color);
  if (!c) {
    if (m.size > 12) m.clear();
    c = makeCanvas(tip.width, tip.height);
    const g = ctx2d(c);
    g.drawImage(tip, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    m.set(color, c);
  }
  return c;
}

export interface DabOpts { brush: Brush; color: RGB; size: number; flow: number; soft?: boolean }
/** A small copy of the layer in memory, read once per stroke: reading the GPU canvas dab by dab stalls phones. */
export interface Sampler { d: Uint8ClampedArray; w: number; h: number; k: number }
export function makeSampler(c: HTMLCanvasElement): Sampler {
  const k = Math.max(1, Math.max(c.width, c.height) / 640);
  const w = Math.max(1, Math.round(c.width / k)), h = Math.max(1, Math.round(c.height / k));
  const s = makeCanvas(w, h), g = ctx2d(s, { willReadFrequently: true });
  g.drawImage(c, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  s.width = s.height = 1;
  return { d, w, h, k };
}
/** The paint tool lays opaque paint; only the opacity knob makes it see-through. */
export const opaque = (b: Brush): Brush => ({ ...b, flow: 1, pOpacity: 0, opacityJitter: 0 });

const grainPats = new WeakMap<HTMLCanvasElement, CanvasPattern>();
const grainM = new DOMMatrix();
export class Painter {
  dirty: Rect = emptyRect();
  private rand = rng(12345);
  private palette: string[] = [];
  private mixColor: RGB;
  private dabCount = 0;
  constructor(public o: DabOpts, public target: CanvasRenderingContext2D, private sampleFrom: Sampler | null) {
    this.mixColor = { ...o.color };
    const b = o.brush;
    if (b.hueJitter || b.lightJitter) {
      const hsv = rgbToHsv(o.color);
      for (let i = 0; i < 8; i++) {
        const h = hsv.h + (this.rand() - 0.5) * 2 * b.hueJitter;
        const v = clamp(hsv.v + (this.rand() - 0.5) * 2 * b.lightJitter * (hsv.v < 0.15 ? 0 : 1) + (hsv.v < 0.15 ? this.rand() * b.lightJitter : 0));
        this.palette.push(rgbStr(hsvToRgb(h, hsv.s, v)));
      }
    }
  }

  /** Paint one dab group at doc position. p = pressure 0..1, tilt 0..1, dir radians. */
  dab(x: number, y: number, size: number, alpha: number, dir: number, az: number) {
    const b = this.o.brush;
    for (let k = 0; k < b.count; k++) {
      let s = size * (1 - b.sizeJitter * this.rand());
      if (s < 0.3) continue;
      let px = x, py = y;
      if (b.scatter) {
        const a = this.rand() * Math.PI * 2, r = this.rand() * b.scatter * size;
        px += Math.cos(a) * r; py += Math.sin(a) * r;
      }
      let ang = (b.angle * Math.PI) / 180;
      if (b.angleMode === 'dir') ang += dir;
      else if (b.angleMode === 'rand') ang = this.rand() * Math.PI * 2;
      else if (b.angleMode === 'azimuth') ang += az;
      if (b.angleJitter) ang += ((this.rand() - 0.5) * 2 * b.angleJitter * Math.PI) / 180;
      const a = alpha * (1 - b.opacityJitter * this.rand());
      this.stamp(px, py, s, a, ang, b.roundness);
    }
  }

  private stamp(x: number, y: number, size: number, alpha: number, ang: number, round: number) {
    const b = this.o.brush, g = this.target;
    let tip = getTip(b.tip, size);
    if (this.o.soft) tip = softTip(tip);
    let color: string;
    if (this.palette.length) color = this.palette[Math.floor(this.rand() * this.palette.length)];
    else if (b.wet > 0 && this.sampleFrom) color = rgbStr(this.wetColor(x, y, size));
    else color = rgbStr(this.o.color);
    const res = tip.width, sx = size / res, sy = (size * round) / res;
    const cos = Math.cos(ang), sin = Math.sin(ang);
    if (!b.grain && b.wet === 0) {
      g.globalAlpha = clamp(alpha);
      g.setTransform(cos * sx, sin * sx, -sin * sy, cos * sy, x, y);
      g.drawImage(tinted(tip, (this.o.soft ? 's' : '') + b.tip.seed + ':' + res, color), -res / 2, -res / 2);
      g.setTransform(1, 0, 0, 1, 0, 0);
    } else {
      const S = Math.ceil(size * 1.45) + 4;
      if (scratch.width < S || scratch.height < S) { scratch.width = scratch.height = Math.min(2100, Math.max(S, scratch.width * 2)); }
      const ox = Math.floor(x - S / 2), oy = Math.floor(y - S / 2);
      sctx.globalCompositeOperation = 'source-over';
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, S, S);
      sctx.globalAlpha = 1;
      sctx.setTransform(cos * sx, sin * sx, -sin * sy, cos * sy, x - ox, y - oy);
      if (b.wet === 0) sctx.drawImage(tinted(tip, (this.o.soft ? 's' : '') + b.tip.seed + ':' + res, color), -res / 2, -res / 2);
      else {
        sctx.drawImage(tip, -res / 2, -res / 2);
        sctx.setTransform(1, 0, 0, 1, 0, 0);
        sctx.globalCompositeOperation = 'source-in';
        sctx.fillStyle = color; sctx.fillRect(0, 0, S, S);
      }
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      if (b.grain) {
        const level = b.grain.depth * (1 - this.lastP * b.grain.pressure * 0.7);
        // one pattern per grain level, made once: making it per dab copied the whole texture every time
        const gc = getGrain(b.grain.tex, level);
        let pat = grainPats.get(gc);
        if (!pat) { pat = sctx.createPattern(gc, 'repeat')!; grainPats.set(gc, pat); }
        grainM.a = grainM.d = b.grain.scale; grainM.e = -ox; grainM.f = -oy;
        pat.setTransform(grainM);
        sctx.globalCompositeOperation = 'destination-in';
        sctx.fillStyle = pat; sctx.fillRect(0, 0, S, S);
      }
      g.globalAlpha = clamp(alpha);
      g.drawImage(scratch, 0, 0, S, S, ox, oy, S, S);
    }
    rectUnionPt(this.dirty, x, y, size * 0.75 + 2);
  }
  lastP = 1;

  private wetColor(x: number, y: number, size: number): RGB {
    const b = this.o.brush;
    if (this.dabCount++ % 3 === 0) {
      const S = this.sampleFrom!, r = Math.max(1, size * 0.35);
      let R = 0, G = 0, B = 0, A = 0, n = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const sx = Math.floor((x - r + (r * 2 * (i + 0.5)) / 4) / S.k), sy = Math.floor((y - r + (r * 2 * (j + 0.5)) / 4) / S.k);
        n++;
        if (sx < 0 || sy < 0 || sx >= S.w || sy >= S.h) continue;
        const o = (sy * S.w + sx) * 4, a = S.d[o + 3];
        R += S.d[o] * a; G += S.d[o + 1] * a; B += S.d[o + 2] * a; A += a;
      }
      const m = this.mixColor;
      if (A > 0) {
        const cov = A / (n * 255), k = b.wet * cov * 0.55;
        m.r = lerp(m.r, R / A, k); m.g = lerp(m.g, G / A, k); m.b = lerp(m.b, B / A, k);
      }
      // the brush slowly reloads its own paint
      const re = 0.06 * (1 - b.wet);
      m.r = lerp(m.r, this.o.color.r, re); m.g = lerp(m.g, this.o.color.g, re); m.b = lerp(m.b, this.o.color.b, re);
    }
    const m = this.mixColor;
    return { r: Math.round(m.r), g: Math.round(m.g), b: Math.round(m.b) };
  }
}

// ---------------------------------------------------------------- dab walker
/** Turns a polyline of samples into evenly spaced dabs with pressure, taper and speed. */
export class DabWalker {
  dist = 0;
  private toNext = 0;
  private prev: Pt | null = null;
  private dir = 0;
  private held: (Pt & { d: number })[] = [];
  constructor(
    private painter: Painter,
    private brush: Brush,
    private baseSize: number,
    private flow: number,
    private isPen: boolean,
    private sizeFloor: number,
  ) {}

  private holdLen() {
    if (this.isPen || this.brush.taperEnd <= 0) return 0;
    return Math.min(160, this.brush.taperEnd * this.baseSize * 2.2);
  }

  feed(p: Pt) {
    const H = this.holdLen();
    if (!this.prev && !this.held.length) { this.walkPoint(p, 1); this.prev = p; return; }
    if (H <= 0) { this.walkTo(p, 1); return; }
    const last = this.held.length ? this.held[this.held.length - 1] : { ...this.prev!, d: this.dist };
    const d = last.d + Math.hypot(p.x - last.x, p.y - last.y);
    this.held.push({ ...p, d });
    while (this.held.length && d - this.held[0].d > H) this.walkTo(this.held.shift()!, 1);
  }
  finish() {
    const H = this.holdLen();
    if (!this.held.length) return;
    const end = this.held[this.held.length - 1].d;
    for (const h of this.held) this.walkTo(h, clamp((end - h.d) / H) );
    this.held = [];
  }

  private sizeAt(p: Pt, taper: number) {
    const b = this.brush;
    const pc = Math.pow(clamp(p.p), 1.25);
    let s = this.baseSize * lerp(1, lerp(b.minSize, 1, pc), b.pSize);
    s *= 1 + p.tilt * b.tiltSize;
    if (!this.isPen && b.taperStart > 0) {
      const L = Math.min(160, b.taperStart * this.baseSize * 2.2);
      s *= lerp(0.12, 1, Math.sqrt(clamp(this.dist / L)));
    }
    s *= lerp(0.06, 1, Math.sqrt(taper));
    if (p.k) s *= p.k;
    return Math.max(this.sizeFloor, s);
  }

  private walkPoint(p: Pt, taper: number) {
    const s = this.sizeAt(p, taper);
    this.paint(p, s);
    this.toNext = this.stepFor(s);
  }
  private boost = 1;
  /**
   * Distance to the next dab. Thin lines used to lay a dab every third of a pixel; they now go at least a fifth of
   * their width apart, and each dab is made a little stronger so the line keeps the same depth of tone.
   */
  private stepFor(s: number) {
    const natural = Math.max(0.35, this.brush.spacing * s), step = Math.max(natural, s * 0.22);
    this.boost = step / natural;
    return step;
  }

  private paint(p: Pt, s: number) {
    const b = this.brush;
    const pc = clamp(p.p);
    let a = this.flow * lerp(1, pc, b.pOpacity) * (1 - p.tilt * b.tiltOpacity * 0.8);
    if (this.boost > 1.001) a = 1 - Math.pow(1 - clamp(a, 0, 0.999), this.boost);
    this.painter.lastP = pc;
    this.painter.dab(p.x, p.y, s, a, this.dir, p.az);
  }

  private walkTo(p: Pt, taper: number) {
    const a = this.prev!;
    const dx = p.x - a.x, dy = p.y - a.y, L = Math.hypot(dx, dy);
    if (L < 1e-6) return;
    const nd = Math.atan2(dy, dx);
    // smooth direction changes so 'follow direction' tips do not flicker
    let dd = nd - this.dir; while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
    this.dir = this.dist === 0 ? nd : this.dir + dd * clamp(L / 6, 0.15, 1);
    let used = 0;
    while (this.toNext <= L - used) {
      used += this.toNext;
      const t = used / L;
      const q: Pt = { x: a.x + dx * t, y: a.y + dy * t, p: lerp(a.p, p.p, t), tilt: lerp(a.tilt, p.tilt, t), az: p.az, k: a.k !== undefined && p.k !== undefined ? lerp(a.k, p.k, t) : p.k };
      this.dist += this.toNext;
      const s = this.sizeAt(q, taper);
      this.paint(q, s);
      this.toNext = this.stepFor(s);
    }
    const rest = L - used;
    this.toNext -= rest; this.dist += rest;
    this.prev = p;
  }
}

// ---------------------------------------------------------------- calligraphy nib
interface Walker { feed(p: Pt): void; finish(): void; prepare?(): void }

/**
 * The roller (orders v8, ch. 4): the unit, a mask in the colour in hand, laid again and again along the finger, each
 * one whole and turned with the line where it lies. Smooth: the units touch; rough: gaps between them. A tap lays one.
 */
const unitInk = new Map<string, HTMLCanvasElement>();
function inkedUnit(name: string, color: RGB): HTMLCanvasElement | null {
  const key = name + rgbStr(color), hit = unitInk.get(key);
  if (hit) return hit;
  const im = unitImg(name);
  if (!im) return null;
  // measured by its drawing, not by the empty margin of its picture, so smooth units really touch
  const W = im.naturalWidth, H = im.naturalHeight, t = makeCanvas(W, H), tg = ctx2d(t, { willReadFrequently: true });
  tg.drawImage(im, 0, 0);
  const d = tg.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) { x0 = y0 = 0; x1 = W - 1; y1 = H - 1; }
  const c = makeCanvas(x1 - x0 + 1, y1 - y0 + 1), g = ctx2d(c);
  g.drawImage(t, -x0, -y0);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = rgbStr(color); g.fillRect(0, 0, c.width, c.height);
  if (unitInk.size > 60) unitInk.clear();
  unitInk.set(key, c);
  return c;
}
export class RollerWalker implements Walker {
  private unit: HTMLCanvasElement | null;
  private w: number; private h: number;
  private pts: Pt[] = [];
  private pending = false;
  private run = 0;                       // how far the finger has gone
  private box: Rect | null = null;       // where the band was drawn last, cleared before it is drawn again
  private laid = false;
  constructor(private g: CanvasRenderingContext2D, private painter: Painter, name: string, color: RGB, private size: number, private smooth: number) {
    this.unit = inkedUnit(name, color);
    // a tap lays one unit as before: its larger side the size in hand
    const iw = this.unit?.width ?? 1, ih = this.unit?.height ?? 1, k = size / Math.max(iw, ih);
    this.w = iw * k; this.h = ih * k;
  }
  feed(p: Pt) {
    const q = this.pts[this.pts.length - 1];
    if (q) this.run += Math.hypot(p.x - q.x, p.y - q.y);
    this.pts.push(p); this.pending = true;
  }
  /** Before each frame is shown: the band again, from the start of the line to the finger. */
  prepare() { if (this.pending) { this.pending = false; this.draw(false); } }
  /**
   * The band: the size in hand is its width, a unit's length along the path its width times its picture's
   * proportions. Smooth: the units touch; rough: a gap up to a whole unit between them.
   */
  private draw(fit: boolean) {
    if (!this.unit || this.pts.length < 2 || this.run < Math.min(6, this.w * 0.25)) return;
    const hw = this.size / 2, band = buildBand(this.pts, hw);
    if (!band) return;
    const unitLen = this.size * (this.unit.width / this.unit.height), gapK = 1 - clamp(this.smooth);
    const mesh = bandMesh(band, hw, unitLen, gapK, fit);
    const old = this.box;
    if (old) this.g.clearRect(old.x, old.y, old.w, old.h);
    this.box = mesh ? drawBand(this.g, this.unit, mesh) : null;
    if (old) rectUnion(this.painter.dirty, old);
    if (this.box) { rectUnion(this.painter.dirty, this.box); this.laid = true; }
  }
  finish() {
    this.pending = false;
    this.draw(true);
    // a tap (or a line too short to turn) lays one unit, upright, as it always did
    if (!this.laid && this.pts.length && this.unit) {
      const s = this.pts[0];
      this.g.drawImage(this.unit, s.x - this.w / 2, s.y - this.h / 2, this.w, this.h);
      rectUnionPt(this.painter.dirty, s.x, s.y, Math.hypot(this.w, this.h) / 2 + 2);
    }
  }
}

/**
 * A reed / steel nib: a line with length and almost no width, held at a fixed angle. Each step sweeps the
 * nib from the previous point to the next and fills the hull, so the width follows the direction of travel
 * and the ends stay sharp. The round preset is a plain round nib.
 */
export class PenWalker implements Walker {
  private prev: Pt | null = null;
  constructor(private painter: Painter, private o: PenOpts & { size: number; isPen: boolean; docPerScreen: number }) {}
  private nib(p: Pt) {
    const o = this.o, pf = o.isPen ? lerp(0.5, 1, clamp(p.p)) : 1;
    const L = o.size * pf * (p.k ?? 1);
    if (o.preset === 1) return { L, u: { x: 0, y: 0 }, w: { x: 0, y: 0 } };
    const a = (o.angle * Math.PI) / 180;
    const len = L * (1 - 0.5 * o.tilt);
    const th = Math.max(0.7 * o.docPerScreen, L * (0.035 + 0.3 * o.tilt));
    return { L, u: { x: (Math.cos(a) * len) / 2, y: (Math.sin(a) * len) / 2 }, w: { x: (-Math.sin(a) * th) / 2, y: (Math.cos(a) * th) / 2 } };
  }
  feed(p: Pt) {
    const g = this.painter.target, o = this.o;
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.fillStyle = g.strokeStyle = rgbStr(this.painter.o.color);
    const n1 = this.nib(p);
    const a = this.prev ?? p;
    if (o.preset === 1) {
      g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = n1.L;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(p.x + (a === p ? 0.01 : 0), p.y); g.stroke();
    } else {
      const n0 = this.nib(a);
      // overlap the previous quad slightly so anti-aliased seams never show
      const dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy) || 1, bx = a.x - (dx / d) * 0.35 * o.docPerScreen, by = a.y - (dy / d) * 0.35 * o.docPerScreen;
      const pts: { x: number; y: number }[] = [];
      for (const [c, n] of [[{ x: bx, y: by }, n0], [p, n1]] as const)
        for (const su of [-1, 1]) for (const sw of [-1, 1]) pts.push({ x: c.x + su * n.u.x + sw * n.w.x, y: c.y + su * n.u.y + sw * n.w.y });
      const h = hull(pts);
      g.beginPath(); h.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y))); g.closePath(); g.fill();
    }
    rectUnionPt(this.painter.dirty, a.x, a.y, n1.L / 2 + 3);
    rectUnionPt(this.painter.dirty, p.x, p.y, n1.L / 2 + 3);
    this.prev = p;
  }
  finish() {}
}
function hull(P: { x: number; y: number }[]) {
  const pts = [...P].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: any, a: any, b: any) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo: any[] = [], up: any[] = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

// ---------------------------------------------------------------- palette-knife relief
const rimC = makeCanvas(8, 8), rimG = ctx2d(rimC);
/**
 * Gives a region of knife paint its body: a reflected light along the edges that face the top right,
 * and a faint inner shadow along the lower edges. Works in place on `c` (colour + alpha), within w×h.
 */
export function impasto(c: HTMLCanvasElement, w: number, h: number, d: number) {
  if (rimC.width < w || rimC.height < h) { rimC.width = Math.max(w, rimC.width); rimC.height = Math.max(h, rimC.height); }
  const g = ctx2d(c);
  const rim = (ox: number, oy: number, col: string) => {
    rimG.globalAlpha = 1;
    rimG.globalCompositeOperation = 'copy'; rimG.drawImage(c, 0, 0, w, h, 0, 0, w, h);
    rimG.globalCompositeOperation = 'destination-out'; rimG.drawImage(c, 0, 0, w, h, ox, oy, w, h);
    rimG.globalCompositeOperation = 'source-in'; rimG.fillStyle = col; rimG.fillRect(0, 0, w, h);
    rimG.globalCompositeOperation = 'source-over';
  };
  // light from the top right: lit where the neighbour toward the light is empty
  rim(-d, d, 'rgba(255,255,255,0.8)');
  g.save(); g.globalCompositeOperation = 'source-atop'; g.drawImage(rimC, 0, 0, w, h, 0, 0, w, h);
  rim(-d * 2, d * 2, 'rgba(255,255,255,0.3)');
  g.drawImage(rimC, 0, 0, w, h, 0, 0, w, h);
  // soft inner shadow along the bottom
  rim(0, -d * 1.3, 'rgba(0,0,0,0.3)');
  g.drawImage(rimC, 0, 0, w, h, 0, 0, w, h);
  g.restore();
}

// ---------------------------------------------------------------- live stroke on a layer
export interface StrokeSettings { size: number; opacity: number; smooth: number; pen?: PenOpts }

export class StrokeEngine {
  pre: HTMLCanvasElement;   // layer before the stroke (undo + live recomposite)
  buf: HTMLCanvasElement;   // accumulated dabs of the current stroke
  preCtx: CanvasRenderingContext2D;
  bufCtx: CanvasRenderingContext2D;
  active = false;
  /** Path drawn with the cutting knife (document px), for the overlay and the cut itself. */
  cutPts: Pt[] = [];
  private layer: Layer | null = null;
  private tool: Tool = 'brush';
  private brush!: Brush;
  private st!: StrokeSettings;
  private color!: RGB;
  private opacity = 1;
  private painter!: Painter;
  private walker!: Walker;
  private live!: LivePath;
  private raw: InPt[] = [];
  private total: Rect = emptyRect();
  private bufUsed: Rect = emptyRect();
  // smudge state
  private smBuf: HTMLCanvasElement | null = null;
  private smTmp: HTMLCanvasElement | null = null;
  private speed = 0;
  private lastRaw: InPt | null = null;
  private isPen = false;
  private viewScale = 1;
  private kn = makeCanvas(8, 8);
  private sampler: Sampler | null = null;
  private ribbon = false;
  private final = false;
  /** The shield in force for this stroke, if any: only what it leaves open is touched. */
  private shield: Shield | null = null;
  private pk: HTMLCanvasElement | null = null;

  constructor(private doc: Doc, private history: History) {
    this.pre = makeCanvas(doc.w, doc.h); this.preCtx = ctx2d(this.pre);
    this.buf = makeCanvas(doc.w, doc.h); this.bufCtx = ctx2d(this.buf);
  }
  resize() {
    this.pre.width = this.buf.width = this.doc.w;
    this.pre.height = this.buf.height = this.doc.h;
  }

  begin(layer: Layer, tool: Tool, brush: Brush, st: StrokeSettings, color: RGB, viewScale: number, isPen: boolean, shield: Shield | null = null) {
    this.active = true;
    // Studio's two new knives (orders v8): the scraping one rubs the paint out, the pushing one drags what is there
    if (tool === 'knife' && brush.knifeMode) tool = brush.knifeMode === 'push' ? 'smudge' : 'eraser';
    this.shield = tool === 'cutter' ? null : shield;
    this.layer = layer; this.tool = tool; this.brush = brush; this.st = st; this.color = color; this.opacity = st.opacity;
    this.isPen = isPen; this.viewScale = viewScale;
    this.total = emptyRect(); this.raw = []; this.cutPts = [];
    this.speed = 0; this.lastRaw = null; this.final = false;
    this.ribbon = tool === 'knife' && brush.ribbon !== undefined && !!ribbonTex(brush.ribbon, color);
    const wet = (tool === 'brush' || tool === 'paint' || tool === 'knife' || tool === 'sponge') && brush.wet > 0 && !this.ribbon;
    this.sampler = wet ? makeSampler(layer.canvas) : null;
    if (tool !== 'cutter') {
      // snapshot via GPU copy
      this.preCtx.globalCompositeOperation = 'copy';
      this.preCtx.drawImage(layer.canvas, 0, 0);
      this.preCtx.globalCompositeOperation = 'source-over';
      const r = clipRect(this.bufUsed, this.doc.w, this.doc.h);
      if (r) this.bufCtx.clearRect(r.x, r.y, r.w, r.h);
      this.bufUsed = emptyRect();
    }
    this.makeWalker();
    // the roller's smooth and rough are the spacing of its units only: its line is steadied alike, never shaken
    this.live = new LivePath(tool === 'roller' ? 0.8 : st.smooth, 1 / viewScale, st.size, (p) => this.walker.feed(p));
  }

  private makeWalker() {
    const { tool, brush, st, layer } = this;
    const target = tool === 'smudge' ? layer!.ctx : this.bufCtx;
    // the sponge's stamps: smoother lays them closer and thicker, rougher spreads them apart
    const b = tool === 'paint' ? opaque(brush) : tool === 'sponge' && brush.tip.shape === 'img' ? { ...brush, spacing: brush.spacing * 2 ** ((0.5 - st.smooth) * 3) } : brush;
    const flow = tool === 'smudge' ? 1 : b.flow;
    this.painter = new Painter({ brush: b, color: this.color, size: st.size, flow, soft: tool === 'paint' }, target, this.sampler);
    if (this.ribbon) {
      this.walker = new RibbonWalker(this.bufCtx, ribbonTex(brush.ribbon!, this.color)!, st.size, this.final, this.painter);
    } else if (tool === 'roller') {
      this.walker = new RollerWalker(this.bufCtx, this.painter, String(brush.tip.name), this.color, st.size, st.smooth);
    } else if (tool === 'cutter') {
      const self = this;
      this.walker = { feed(p) { self.cutPts.push(p); }, finish() {} };
    } else if (tool === 'pen' && brush.group === -1) {
      this.walker = new PenWalker(this.painter, { ...(st.pen ?? { preset: 0, angle: 12, tilt: 0 }), size: st.size, isPen: this.isPen, docPerScreen: 1 / this.viewScale });
    } else {
      this.walker = new DabWalker(this.painter, b, st.size, flow, this.isPen, Math.max(0.6, 0.5 / this.viewScale));
      if (tool === 'smudge') this.setupSmudge(st.size);
    }
  }

  add(q: InPt) {
    if (!this.active) return;
    if (!this.isPen && this.brush.speedThin > 0 && !(this.tool === 'pen' && this.brush.group === -1)) {
      if (this.lastRaw) {
        const dt = Math.max(1, q.t - this.lastRaw.t);
        const v = (Math.hypot(q.x - this.lastRaw.x, q.y - this.lastRaw.y) * this.viewScale) / dt;
        this.speed += (v - this.speed) * 0.2;
      }
      q = { ...q, p: 1 - this.brush.speedThin * clamp(this.speed / 3.5) };
    }
    this.lastRaw = q;
    this.raw.push(q);
    this.live.push(q);
  }

  /** Finish the stroke. With smoothing, the whole line is re-fitted and re-laid without lag. */
  end(): boolean {
    if (!this.active) return false;
    this.live.finish();
    this.walker.finish();
    // the roller fits its own path (its smoothness is the spacing of its units, not a lag of the line)
    if (this.tool !== 'roller' && (this.ribbon || (smoothAmount(this.st.smooth) > 0.02 && this.raw.length > 3))) this.relay();
    else this.flush();
    this.active = false;
    if (this.tool === 'cutter') return false;
    const r = clipRect(this.total, this.doc.w, this.doc.h);
    const layer = this.layer!;
    if (r) {
      const before = this.preCtx.getImageData(r.x, r.y, r.w, r.h);
      this.history.push(pixelCmd(this.doc, layer, r, before));
      layer.touch();
    }
    this.cleanupSmudge();
    return !!r;
  }

  private relay() {
    const pts = this.raw.length > 3 ? fitStroke(this.raw, this.st.smooth, 1 / this.viewScale) : this.raw.map((q) => ({ ...q }));
    if (this.tool === 'cutter') { this.cutPts = pts; return; }
    this.flush();
    const L = this.layer!;
    const old = clipRect(this.total, this.doc.w, this.doc.h);
    if (this.tool === 'smudge') {
      if (old) { L.ctx.clearRect(old.x, old.y, old.w, old.h); L.ctx.drawImage(this.pre, old.x, old.y, old.w, old.h, old.x, old.y, old.w, old.h); }
      this.cleanupSmudge();
    } else {
      const r = clipRect(this.bufUsed, this.doc.w, this.doc.h);
      if (r) this.bufCtx.clearRect(r.x, r.y, r.w, r.h);
    }
    this.final = true;
    this.makeWalker();
    for (const p of pts) this.walker.feed(p);
    this.walker.finish();
    if (old) rectUnion(this.painter.dirty, old);
    this.flush();
  }

  cancel() {
    if (!this.active) return;
    this.active = false;
    this.cutPts = [];
    const r = clipRect(this.total, this.doc.w, this.doc.h);
    const L = this.layer!;
    if (r && this.tool !== 'cutter') {
      L.ctx.clearRect(r.x, r.y, r.w, r.h);
      L.ctx.drawImage(this.pre, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
    }
    this.cleanupSmudge();
  }

  /** Re-composite the stroke buffer over the snapshot in the region touched since last frame. */
  flush() {
    if (!this.layer || this.tool === 'cutter') return;
    this.walker?.prepare?.();
    if (this.tool === 'smudge') {
      if (this.shield) { const r = clipRect(this.painter.dirty, this.doc.w, this.doc.h); if (r) this.shield.restoreGuarded(this.layer, this.pre, r); }
      rectUnion(this.total, this.painter.dirty); this.painter.dirty = emptyRect();
      return;
    }
    const d = this.painter.dirty;
    if (!isFinite(d.x)) return;
    let relief = 0;
    if (this.tool === 'knife' && !this.ribbon) {
      // the relief reads neighbours, so recompute a margin around the new paint
      relief = knifeRelief(this.st.size);
      const m = Math.ceil(relief * 2 + 3);
      d.x -= m; d.y -= m; d.w += 2 * m; d.h += 2 * m;
    }
    rectUnion(this.bufUsed, d);
    rectUnion(this.total, d);
    const r = clipRect(d, this.doc.w, this.doc.h);
    this.painter.dirty = emptyRect();
    if (!r) return;
    const g = this.layer.ctx;
    g.save();
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.clearRect(r.x, r.y, r.w, r.h);
    g.drawImage(this.pre, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
    g.globalAlpha = this.opacity;
    g.globalCompositeOperation = this.tool === 'eraser' ? 'destination-out' : this.brush.blend;
    if (this.tool === 'knife' && !this.ribbon) {
      const k = this.kn;
      if (k.width < r.w || k.height < r.h) { k.width = Math.max(k.width, r.w); k.height = Math.max(k.height, r.h); }
      const kg = ctx2d(k);
      kg.globalCompositeOperation = 'copy'; kg.drawImage(this.buf, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
      kg.globalCompositeOperation = 'source-over';
      impasto(k, r.w, r.h, relief);
      if (this.shield) this.shield.keepOpen(kg, r);
      g.drawImage(k, 0, 0, r.w, r.h, r.x, r.y, r.w, r.h);
    } else if (this.shield) {
      // only what the shield leaves open reaches the layer (paint, stamps and rubbing out alike)
      const t = this.shield.scratch(r.w, r.h), tg = ctx2d(t);
      tg.globalCompositeOperation = 'copy'; tg.drawImage(this.buf, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
      tg.globalCompositeOperation = 'source-over';
      this.shield.keepOpen(tg, r);
      g.drawImage(t, 0, 0, r.w, r.h, r.x, r.y, r.w, r.h);
    } else g.drawImage(this.buf, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
    g.restore();
  }

  // ---- smudge: a pick-up buffer that is dragged along and slowly refilled
  private setupSmudge(size: number) {
    const D = Math.min(1024, Math.ceil(size * 1.5) + 4);
    this.smBuf = makeCanvas(D, D); this.smTmp = makeCanvas(D, D);
    const brush = this.brush, layer = this.layer!;
    const sb = ctx2d(this.smBuf), st = ctx2d(this.smTmp);
    let first = true;
    const strength = this.opacity;
    const self = this;
    // replace the painter's stamping with a smudge operation
    (this.painter as any).dab = function (x: number, y: number, s: number, alpha: number, dir: number) {
      const ox = Math.round(x - D / 2), oy = Math.round(y - D / 2);
      if (first) { self.pickUp(sb, ox, oy, D); first = false; return; }
      const tip = getTip(brush.tip, s);
      const res = tip.width, sc = Math.min(s, D / 1.45) / res;
      st.globalCompositeOperation = 'copy'; st.globalAlpha = 1;
      st.drawImage(self.smBuf!, 0, 0);
      st.globalCompositeOperation = 'destination-in';
      let ang = (brush.angle * Math.PI) / 180 + (brush.angleMode === 'dir' ? dir : 0);
      st.setTransform(Math.cos(ang) * sc, Math.sin(ang) * sc, -Math.sin(ang) * sc * brush.roundness, Math.cos(ang) * sc * brush.roundness, D / 2, D / 2);
      st.drawImage(tip, -res / 2, -res / 2);
      st.setTransform(1, 0, 0, 1, 0, 0);
      layer.ctx.globalAlpha = clamp(strength * (0.35 + 0.65 * alpha));
      layer.ctx.drawImage(self.smTmp!, ox, oy);
      // a tissue lifts a little colour off as it goes (only the brushes that say so)
      if (brush.lift) {
        const c = layer.ctx; c.save();
        c.globalCompositeOperation = 'destination-out'; c.globalAlpha = clamp(brush.lift * (0.35 + 0.65 * alpha));
        c.setTransform(Math.cos(ang) * sc, Math.sin(ang) * sc, -Math.sin(ang) * sc * brush.roundness, Math.cos(ang) * sc * brush.roundness, x, y);
        c.drawImage(tip, -res / 2, -res / 2);
        c.restore();
      }
      layer.ctx.globalAlpha = 1;
      // decay + pick up what is under the brush now
      const pick = 0.18 + (1 - strength) * 0.5;
      sb.globalCompositeOperation = 'destination-out';
      sb.fillStyle = `rgba(0,0,0,${pick * 0.45})`; sb.fillRect(0, 0, D, D);
      sb.globalCompositeOperation = 'source-over'; sb.globalAlpha = pick;
      self.pickUp(sb, ox, oy, D);
      sb.globalAlpha = 1;
      rectUnionPt(this.dirty, x, y, D / 2 + 1);
    };
    // smudge needs dense spacing for smooth drags
    const b2 = { ...brush, spacing: Math.min(brush.spacing, 0.08), count: 1, scatter: 0 };
    this.walker = new DabWalker(this.painter, b2, size, 1, this.isPen, 1);
  }
  /** The blender picks up what lies under it; behind a shield, only what lies on the open side. */
  private pickUp(sb: CanvasRenderingContext2D, ox: number, oy: number, D: number) {
    const L = this.layer!;
    if (!this.shield) { sb.drawImage(L.canvas, ox, oy, D, D, 0, 0, D, D); return; }
    if (!this.pk || this.pk.width !== D) this.pk = makeCanvas(D, D);
    const pg = ctx2d(this.pk);
    pg.globalCompositeOperation = 'copy'; pg.drawImage(L.canvas, ox, oy, D, D, 0, 0, D, D);
    pg.globalCompositeOperation = 'source-over';
    this.shield.keepOpen(pg, { x: ox, y: oy, w: D, h: D });
    sb.drawImage(this.pk, 0, 0);
  }
  private cleanupSmudge() {
    if (this.pk) { this.pk.width = this.pk.height = 1; this.pk = null; }
    if (this.smBuf) { this.smBuf.width = this.smBuf.height = 1; this.smTmp!.width = this.smTmp!.height = 1; this.smBuf = this.smTmp = null; }
  }
}

// ---------------------------------------------------------------- previews
/** Draws an S-shaped sample stroke for the brush library (no stabiliser). */
export function previewStroke(g: CanvasRenderingContext2D, w: number, h: number, brush: Brush, color: RGB, sizeOverride?: number, kind: 'soft' | 'knife' | '' = '') {
  if (brush.ribbon !== undefined) { ribbonPreview(g, w, h, brush.ribbon, color); return; }
  if (kind === 'soft') brush = opaque(brush);
  const size = sizeOverride ?? Math.min(h * 0.42, Math.max(3, brush.size * 0.9));
  const buf = makeCanvas(w, h), bg = ctx2d(buf);
  const painter = new Painter({ brush, color, size, flow: brush.flow, soft: kind === 'soft' }, bg, null);
  const walker = new DabWalker(painter, brush, size, brush.flow, true, 0.5);
  const pad = Math.min(w * 0.12, size * 0.8 + 6);
  const N = 60;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = pad + (w - pad * 2) * t;
    const y = h / 2 + Math.sin(t * Math.PI * 2) * (h / 2 - size * 0.6 - 4) * 0.55;
    const p = Math.sin(Math.PI * Math.min(1, t * 1.05)) * 0.85 + 0.15;
    walker.feed({ x, y, p, tilt: 0, az: 0 });
  }
  walker.finish();
  if (kind === 'knife') impasto(buf, w, h, knifeRelief(size) * 1.4);
  g.save();
  g.globalAlpha = kind === 'soft' ? 1 : Math.max(brush.opacity, 0.85);
  g.globalCompositeOperation = brush.blend === 'lighter' ? 'lighter' : 'source-over';
  g.drawImage(buf, 0, 0);
  g.restore();
}
