// The shield: what a layer holds, taken at one moment, marks where the hand may work and where it may not.
// An inner shield guards what lies inside the layer's shapes (work goes around them); an outer shield guards
// everything outside them (work stays within). Whatever is guarded wears a red veil on the screen, deepest
// at its border, which is never drawn into the picture, its saving or its filming.
import type { Doc, Layer } from './doc';
import { makeCanvas, ctx2d, Rect } from './util';

export type ShieldMode = 'in' | 'out';

export class Shield {
  /** Where work may land: its alpha is how much of a stroke passes (document size). */
  readonly open: HTMLCanvasElement;
  /** The red veil over what is guarded, at half size: soft by nature, so a quarter of the memory. */
  readonly veil: HTMLCanvasElement;
  private tmp = makeCanvas(8, 8);

  constructor(readonly layer: Layer, readonly mode: ShieldMode, doc: Doc) {
    const w = doc.w, h = doc.h;
    // ---- where work may land
    this.open = makeCanvas(w, h);
    const g = ctx2d(this.open);
    if (mode === 'out') {
      // outer: the shapes themselves are open, all around them is guarded
      g.drawImage(layer.canvas, 0, 0);
    } else {
      // inner: the shapes are guarded, all around them is open
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-out';
      g.drawImage(layer.canvas, 0, 0);
      g.globalCompositeOperation = 'source-over';
    }
    // ---- the veil
    const k = 0.5, vw = Math.max(1, Math.round(w * k)), vh = Math.max(1, Math.round(h * k));
    this.veil = makeCanvas(vw, vh);
    const v = ctx2d(this.veil);
    const guard = makeCanvas(vw, vh), gg = ctx2d(guard);
    gg.fillStyle = '#000'; gg.fillRect(0, 0, vw, vh);
    gg.globalCompositeOperation = 'destination-out';
    gg.drawImage(this.open, 0, 0, vw, vh);
    // a light wash over all that is guarded
    v.fillStyle = 'rgba(226,32,40,0.16)'; v.fillRect(0, 0, vw, vh);
    v.globalCompositeOperation = 'destination-in';
    v.drawImage(guard, 0, 0);
    v.globalCompositeOperation = 'source-over';
    // a clear red border, fading into the guarded side
    if ('filter' in v) {
      const band = makeCanvas(vw, vh), bg = ctx2d(band);
      const r = Math.max(3, Math.round(Math.max(vw, vh) / 140));
      bg.filter = `blur(${r}px)`;
      bg.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) bg.drawImage(this.open, 0, 0, vw, vh);
      bg.filter = 'none';
      bg.globalCompositeOperation = 'destination-in'; bg.drawImage(guard, 0, 0);
      bg.globalCompositeOperation = 'source-in'; bg.fillStyle = 'rgba(232,24,34,0.88)'; bg.fillRect(0, 0, vw, vh);
      v.drawImage(band, 0, 0);
      band.width = band.height = 1;
    }
    guard.width = guard.height = 1;
  }

  /** Keep in `g` (whose top-left stands at document point r.x, r.y) only what may land: `g` must hold r.w × r.h. */
  keepOpen(g: CanvasRenderingContext2D, r: Rect) {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(this.open, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    g.restore();
  }

  /**
   * Fold the guarded part of a region back to what it was before: `layer` = before × guarded + now × open.
   * For tools that work on the layer itself (the blender).
   */
  restoreGuarded(layer: Layer, before: HTMLCanvasElement, r: Rect) {
    const t = this.scratch(r.w, r.h), tg = ctx2d(t);
    // what is there now, kept only where it may be
    tg.globalCompositeOperation = 'copy'; tg.drawImage(layer.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    tg.globalCompositeOperation = 'destination-in'; tg.drawImage(this.open, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    tg.globalCompositeOperation = 'source-over';
    const g = layer.ctx;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    // (never "copy" here: it would wipe the whole layer outside the region)
    g.globalCompositeOperation = 'source-over';
    g.clearRect(r.x, r.y, r.w, r.h);
    g.drawImage(before, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(this.open, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
    // the two parts add up exactly (premultiplied), so the border keeps its soft edge
    g.globalCompositeOperation = 'lighter';
    g.drawImage(t, 0, 0, r.w, r.h, r.x, r.y, r.w, r.h);
    g.restore();
  }

  /** A small working canvas, grown when needed and kept for the next dab. */
  scratch(w: number, h: number) {
    const t = this.tmp;
    if (t.width < w || t.height < h) { t.width = Math.max(t.width, w); t.height = Math.max(t.height, h); }
    else ctx2d(t).clearRect(0, 0, w, h);
    return t;
  }

  /** Lay the red veil over the screen, under the transform of the paper. */
  drawVeil(g: CanvasRenderingContext2D, w: number, h: number) {
    g.save();
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(this.veil, 0, 0, w, h);
    g.restore();
  }

  free() {
    this.open.width = this.open.height = 1;
    this.veil.width = this.veil.height = 1;
    this.tmp.width = this.tmp.height = 1;
  }
}
