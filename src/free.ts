// Free pieces (Studio): pictures, pages, notes, tables, text, video and sound keep their own source and place,
// so they are drawn from it on the screen and may sit beside the paper, in sight while one draws from them.
// The layer's own pixels stay the paper's copy (thumbnails, saving, export): only what lies on the paper.
import { Layer } from './doc';
import { Rect, makeCanvas, ctx2d } from './util';
import { drawMedia, mediaCorners } from './media';
import { paintText, textSize } from './text';

/** The free piece of a layer, if its pixels still come from it (a brush or filter on them makes it a plain picture). */
export function freeOf(l: Layer): 'media' | 'obj' | 'text' | null {
  if (l.media) return 'media';
  if (l.obj) { if (l.drawnAt === l.version) return 'obj'; delete l.obj; return null; }
  if (l.text && l.drawnAt === l.version) return 'text';
  return null;
}

/** Corners of a free piece on the document (they may lie off the paper). */
export function freeCorners(l: Layer): { x: number; y: number }[] | null {
  const k = freeOf(l);
  if (!k) return null;
  if (k === 'media') return mediaCorners(l.media!);
  let m: DOMMatrix, w: number, h: number;
  if (k === 'obj') { m = l.obj!.m; w = l.obj!.src.width; h = l.obj!.src.height; }
  else { m = new DOMMatrix(l.text!.m); ({ w, h } = textSize(l.text!)); }
  return [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => { const p = m.transformPoint(new DOMPoint(x, y)); return { x: p.x, y: p.y }; });
}
export function freeBox(l: Layer): Rect | null {
  const c = freeCorners(l);
  if (!c) return null;
  const xs = c.map((p) => p.x), ys = c.map((p) => p.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  return { x: x0, y: y0, w: Math.max(1, Math.max(...xs) - x0), h: Math.max(1, Math.max(...ys) - y0) };
}
/** Whether any of it lies off the paper. */
export function offPaper(l: Layer, w: number, h: number, m?: DOMMatrix | null) {
  const c = freeCorners(l);
  if (!c) return false;
  return c.some((p0) => { const p = m ? m.transformPoint(new DOMPoint(p0.x, p0.y)) : p0; return p.x < -1 || p.y < -1 || p.x > w + 1 || p.y > h + 1; });
}
/** Is the document point (x, y) on this free piece (inside its frame)? */
export function hitFree(l: Layer, x: number, y: number) {
  const c = freeCorners(l);
  if (!c) return false;
  let inside = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const a = c[i], b = c[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Draw a free piece with `base` (screen ← document). */
export function drawFree(g: CanvasRenderingContext2D, l: Layer, base: DOMMatrix, now = performance.now()) {
  const k = freeOf(l);
  if (k === 'media') { g.setTransform(base.multiply(l.media!.m)); drawMedia(g, l.media!, now); }
  else if (k === 'obj') { g.setTransform(base.multiply(l.obj!.m)); g.drawImage(l.obj!.src, 0, 0); }
  else if (k === 'text') paintText(g, l.text!, base);
  g.setTransform(base);
}

/** Lay the picture onto the layer's own pixels (the part on the paper). */
export function renderObj(l: Layer) {
  const o = l.obj;
  if (!o) return;
  const g = l.ctx;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, l.canvas.width, l.canvas.height);
  g.imageSmoothingQuality = 'high';
  g.setTransform(o.m); g.drawImage(o.src, 0, 0);
  g.restore();
  l.touch();
  l.drawnAt = l.version;
}

/** Keep a picture whole (up to a sensible size) and place it at (x, y, W, H) on the document. */
export function makeObj(src: CanvasImageSource, sw: number, sh: number, x: number, y: number, W: number, H: number) {
  const k = Math.min(1, 2400 / Math.max(sw, sh));
  const c = makeCanvas(Math.max(1, Math.round(sw * k)), Math.max(1, Math.round(sh * k)));
  const g = ctx2d(c); g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return { src: c, m: new DOMMatrix().translateSelf(x, y).scaleSelf(W / c.width, H / c.height) };
}
