// Palette-knife marks painted from real knife strokes (public-studio/knives). Each mark is grey relief + alpha,
// lying upright: the loaded start of the stroke at the top, the dry tail at the bottom. A stroke lays the
// mark along the path in thin slices: the start as painted, the body repeated back and forth, the tail at the end.
import { RGB, makeCanvas, ctx2d, Rect, rectUnionPt, emptyRect } from './util';
import { shadeLike } from './tint';

export const RIBBON_COUNT = 20;
interface Raw { d: Uint8ClampedArray; w: number; h: number }
const raws: (Raw | null)[] = new Array(RIBBON_COUNT).fill(null);
let loading: Promise<void> | null = null;

export function preloadRibbons(): Promise<void> {
  if (loading) return loading;
  loading = Promise.all(Array.from({ length: RIBBON_COUNT }, (_, i) => new Promise<void>((res) => {
    const im = new Image();
    im.onload = () => {
      const c = makeCanvas(im.naturalWidth, im.naturalHeight), g = ctx2d(c, { willReadFrequently: true });
      g.drawImage(im, 0, 0);
      raws[i] = { d: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
      res();
    };
    im.onerror = () => res();
    im.src = `knives/k${i}.webp`;
  }))).then(() => {});
  return loading;
}
export const ribbonReady = (i: number) => !!raws[i];

const cache = new Map<string, HTMLCanvasElement>();
/** The mark in a colour: its grey relief shades the colour (0.5 grey = the colour itself). */
export function ribbonTex(i: number, col: RGB): HTMLCanvasElement | null {
  const r = raws[i];
  if (!r) return null;
  const key = i + ':' + col.r + ',' + col.g + ',' + col.b;
  let c = cache.get(key);
  if (c) return c;
  if (cache.size > 64) cache.clear();
  c = makeCanvas(r.w, r.h);
  const g = ctx2d(c), img = g.createImageData(r.w, r.h), o = img.data, s = r.d;
  for (let j = 0; j < s.length; j += 4) {
    const L = Math.min(1, Math.max(0, 0.5 + (s[j] / 255 - 0.5) * 1.3)); // a little more body to the relief
    o[j] = shadeLike(col.r, L, 0.5); o[j + 1] = shadeLike(col.g, L, 0.5); o[j + 2] = shadeLike(col.b, L, 0.5); o[j + 3] = s[j + 3];
  }
  g.putImageData(img, 0, 0);
  cache.set(key, c);
  return c;
}

interface P { x: number; y: number }
const HEAD = 0.36, TAIL = 0.34;

export class RibbonWalker {
  private pts: P[] = [];
  private arc: number[] = [];
  private done = 0; // arc length already laid (doc px)
  private k: number; // doc px per texture px
  constructor(private g: CanvasRenderingContext2D, private tex: HTMLCanvasElement, private width: number, private final: boolean, private holder: { dirty: Rect }) {
    this.k = width / tex.width;
  }
  feed(p: P) {
    const n = this.pts.length;
    if (n) {
      const q = this.pts[n - 1], d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < 0.3) return;
      this.arc.push(this.arc[n - 1] + d);
    } else this.arc.push(0);
    this.pts.push({ x: p.x, y: p.y });
    // live: lay down what is far enough behind the finger for its direction to be known
    if (!this.final) this.lay(this.total() - this.win(), -1);
  }
  finish() {
    if (this.pts.length < 2) {
      if (!this.pts.length) return;
      // a tap: one short mark pointing down
      const p = this.pts[0];
      this.pts = [{ x: p.x, y: p.y - this.width * 0.4 }, { x: p.x, y: p.y + this.width * 0.4 }];
      this.arc = [0, this.width * 0.8];
    }
    this.lay(this.total(), this.final ? this.total() : -1);
  }
  private total() { return this.arc[this.arc.length - 1] ?? 0; }
  private win() { return Math.max(2, this.width * 0.35); }
  private at(s: number): P {
    const a = this.arc, n = a.length;
    if (s <= 0) return this.pts[0];
    if (s >= a[n - 1]) return this.pts[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= s) lo = m; else hi = m; }
    const t = (s - a[lo]) / (a[hi] - a[lo] || 1), p = this.pts[lo], q = this.pts[hi];
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
  }
  /** Texture row for arc position s (doc px); U = whole stroke length when known. */
  private row(s: number, U: number) {
    const H = this.tex.height, u = s / this.k, head = H * HEAD, tail = H * TAIL, M = H - head - tail;
    const pp = (x: number) => { const t = x % (2 * M); return t < M ? t : 2 * M - t; };
    if (U < 0) return u < head ? u : head + pp(u - head);
    const Uu = U / this.k;
    if (Uu <= head + tail) return (u / Uu) * (H - 1);
    if (u < head) return u;
    if (u > Uu - tail) return H - (Uu - u);
    return head + pp(u - head);
  }
  private lay(to: number, U: number) {
    const g = this.g, tex = this.tex, k = this.k, W = tex.width, H = tex.height;
    const step = Math.max(0.6, Math.min(2, k * 1.5)), w = this.win();
    g.save(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    for (let s = this.done; s < to; s += step) {
      const p = this.at(s), a = this.at(s - w), b = this.at(s + w);
      let tx = b.x - a.x, ty = b.y - a.y; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      const v = Math.min(H - 1, Math.max(0, this.row(s, U)));
      const rows = Math.max(1, step / k);
      g.setTransform(ty * k, -tx * k, tx * k, ty * k, p.x, p.y);
      g.drawImage(tex, 0, Math.floor(v), W, Math.min(rows + 1, H - Math.floor(v)), -W / 2, 0, W, rows * 1.12);
      rectUnionPt(this.holder.dirty, p.x, p.y, this.width * 0.6 + 3);
      this.done = s + step;
    }
    g.restore();
  }
}

/** Sample S-stroke for the knife list. */
export function ribbonPreview(g: CanvasRenderingContext2D, w: number, h: number, i: number, col: RGB) {
  const tex = ribbonTex(i, col);
  if (!tex) return false;
  const width = h * 0.62;
  const rw = new RibbonWalker(g, tex, width, true, { dirty: emptyRect() }), pad = width * 0.5;
  for (let j = 0; j <= 80; j++) {
    const t = j / 80;
    rw.feed({ x: pad + (w - 2 * pad) * t, y: h / 2 + Math.sin(t * Math.PI * 2) * (h / 2 - width * 0.55) * 0.5 });
  }
  rw.finish();
  return true;
}
