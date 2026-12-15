// Screen ⇄ document transform with pan, zoom and rotation, plus the compositor.
import { Doc, Layer } from './doc';
import { makeCanvas, ctx2d, Rect } from './util';
import { drawQuad, P } from './warp';
import { drawMedia } from './media';

export class View {
  x = 0; y = 0; s = 1; r = 0; // screen = T(x,y)·R(r)·S(s)·doc
  matrix() { return new DOMMatrix().translateSelf(this.x, this.y).rotateSelf((this.r * 180) / Math.PI).scaleSelf(this.s); }
  toDoc(sx: number, sy: number) {
    const dx = sx - this.x, dy = sy - this.y, c = Math.cos(-this.r), n = Math.sin(-this.r);
    return { x: (dx * c - dy * n) / this.s, y: (dx * n + dy * c) / this.s };
  }
  toScreen(x: number, y: number) {
    const c = Math.cos(this.r), n = Math.sin(this.r);
    return { x: this.x + (x * c - y * n) * this.s, y: this.y + (x * n + y * c) * this.s };
  }
  fit(vw: number, vh: number, w: number, h: number, margin = 0.92) {
    this.r = 0;
    this.s = Math.min((vw * margin) / w, (vh * margin) / h);
    this.x = (vw - w * this.s) / 2; this.y = (vh - h * this.s) / 2;
  }
  /** Zoom by k around screen point (px,py). */
  zoomAt(k: number, px: number, py: number) {
    const ns = Math.min(64, Math.max(0.03, this.s * k)); k = ns / this.s;
    this.x = px + (this.x - px) * k; this.y = py + (this.y - py) * k; this.s = ns;
  }
}

let checker: CanvasPattern | null = null;
function checkerPattern(g: CanvasRenderingContext2D) {
  if (checker) return checker;
  const c = makeCanvas(16, 16), x = ctx2d(c);
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 16, 16);
  x.fillStyle = '#d4d4d8'; x.fillRect(0, 0, 8, 8); x.fillRect(8, 8, 8, 8);
  checker = g.createPattern(c, 'repeat');
  return checker!;
}

export interface FloatLayer { layers: Layer[]; box: Rect; q: P[]; m: DOMMatrix | null }

/** One picture of everything that does not move, between the layers that do (a playing sound or video, a moving picture). */
let cache: { key: string; segs: HTMLCanvasElement[]; live: Layer[] } | null = null;
const MAX_LIVE = 3;

/**
 * Draw the paper and its layers. With `animating` (only media are changing) the still layers are drawn once into
 * screen-sized pictures and reused, so a playing sound costs a few copies a frame instead of every layer again:
 * redrawing them all, sixty times a second, is what made phones stutter and the screen shake while music played.
 */
export function composite(g: CanvasRenderingContext2D, doc: Doc, view: View, dpr: number, vw: number, vh: number, float: FloatLayer | null, animating = false) {
  const live = doc.layers.filter((l) => l.visible && l.media?.ready);
  if (!animating || float || !live.length || live.length > MAX_LIVE) { cache = null; drawAll(g, doc, view, dpr, vw, vh, float); return; }
  const key = [view.x, view.y, view.s, view.r, dpr, vw, vh, doc.bgColor, doc.bgVisible, doc.w, doc.h,
    ...doc.layers.map((l) => l.id + ':' + l.version + ':' + +l.visible + ':' + l.opacity + (l.media ? 'M' : ''))].join('|');
  const W = Math.round(vw * dpr), H = Math.round(vh * dpr);
  if (!cache || cache.key !== key) {
    const segs = cache?.segs ?? [];
    for (let i = 0; i <= live.length; i++) {
      let c = segs[i];
      if (!c) { c = makeCanvas(W, H); segs[i] = c; }
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      const cg = ctx2d(c);
      cg.setTransform(1, 0, 0, 1, 0, 0); cg.clearRect(0, 0, W, H);
      // segment i: the layers between live layer i-1 and live layer i (the first also holds the paper)
      const from = i === 0 ? 0 : doc.layers.indexOf(live[i - 1]) + 1, to = i === live.length ? doc.layers.length : doc.layers.indexOf(live[i]);
      drawAll(cg, doc, view, dpr, vw, vh, null, i === 0, doc.layers.slice(from, to));
    }
    segs.length = live.length + 1;
    cache = { key, segs, live };
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.drawImage(cache.segs[0], 0, 0);
  const base = new DOMMatrix([dpr, 0, 0, dpr, 0, 0]).multiplySelf(view.matrix()), now = performance.now();
  live.forEach((l, i) => {
    g.save();
    g.setTransform(base); g.beginPath(); g.rect(0, 0, doc.w, doc.h); g.clip();
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.globalAlpha = l.opacity;
    g.setTransform(base.multiply(l.media!.m));
    drawMedia(g, l.media!, now);
    g.restore();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(cache!.segs[i + 1], 0, 0);
  });
}

function drawAll(g: CanvasRenderingContext2D, doc: Doc, view: View, dpr: number, vw: number, vh: number, float: FloatLayer | null, paper = true, only?: Layer[]) {
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const m = view.matrix();
  const base = new DOMMatrix([dpr, 0, 0, dpr, 0, 0]).multiplySelf(m);
  if (paper) {
  g.fillStyle = '#2a2a2c'; g.fillRect(0, 0, vw, vh);
  g.setTransform(base);
  // paper shadow
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 24 * dpr; g.shadowOffsetY = 6 * dpr;
  g.fillStyle = doc.bgVisible ? doc.bgColor : '#ffffff';
  g.fillRect(0, 0, doc.w, doc.h);
  g.restore();
  if (!doc.bgVisible) {
    g.save(); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // checker drawn in screen space so it stays crisp at every zoom
    g.beginPath();
    const p = [view.toScreen(0, 0), view.toScreen(doc.w, 0), view.toScreen(doc.w, doc.h), view.toScreen(0, doc.h)];
    g.moveTo(p[0].x, p[0].y); p.slice(1).forEach((q) => g.lineTo(q.x, q.y)); g.closePath();
    g.fillStyle = checkerPattern(g); g.fill();
    g.restore();
  }
  }
  g.setTransform(base);
  g.imageSmoothingEnabled = view.s < 2;
  g.imageSmoothingQuality = 'high';
  // clip to the paper so floating/transformed content does not spill out
  g.save();
  g.beginPath(); g.rect(0, 0, doc.w, doc.h); g.clip();
  const now = performance.now();
  for (const l of only ?? doc.layers) {
    if (!l.visible) continue;
    g.globalAlpha = l.opacity;
    const fl = !!float && float.layers.includes(l), md = l.media;
    if (md?.ready && !(fl && !float!.m)) {
      // video, sound and moving pictures are drawn live from their source, never through the layer's pixels:
      // repainting a whole layer every frame is what made the other layers flicker on phones
      const mm = md.m;
      g.setTransform((fl ? base.multiply(float!.m!) : base).multiply(mm));
      drawMedia(g, md, now);
      g.setTransform(base);
    } else if (fl) {
      if (float!.m) { g.setTransform(base.multiply(float!.m)); g.drawImage(l.canvas, 0, 0); }
      else drawQuad(g, l.canvas, float!.box, float!.q, 10);
      g.setTransform(base);
    } else g.drawImage(l.canvas, 0, 0);
  }
  g.restore();
  g.globalAlpha = 1;
  g.setTransform(1, 0, 0, 1, 0, 0);
}
