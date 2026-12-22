// Document model: an ordered stack of raster layers on top of a colour background,
// plus the undo history that edits it.
import { makeCanvas, ctx2d, freeCanvas, Rect, isIOS } from './util';

let LAYER_ID = 1;

export class Layer {
  id = LAYER_ID++;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  visible = true;
  locked = false;
  opacity = 1;
  version = 0; // bumps on every pixel change (autosave + thumbnails)
  /** Video or sound placed on this layer (Studio); its pixels are rendered from it. */
  media?: import('./media').Media;
  /** Text placed on this layer (Studio): its pixels are drawn from it, so it can be edited and recoloured. */
  text?: import('./text').TextSpec;
  /** A name, number or sign the artist gave the layer. */
  name?: string;
  /**
   * A picture brought in whole (photo, page of a PDF, note, table…): kept with its own pixels and place, so it
   * can be moved beside the paper and stay in sight there (a reference to draw from), and come back unharmed.
   */
  obj?: { src: HTMLCanvasElement; m: DOMMatrix };
  /** A table brought in from the + menu (Studio): its cells and settings, so it can be opened and changed again. */
  table?: import('./inserts').TableSpec;
  /** The version at which `obj` or `text` last drew the layer: any later change to its pixels makes it a plain picture. */
  drawnAt?: number;
  /** What was brought onto it from the device or the + menu (image, table, audio, video, anim, pdf, note, text): its mark in the layers list. */
  kind?: string;
  /** Its colour in the layers list (a hue, 0–360): a faint wash that tells the layers apart at a glance. */
  hue?: number;
  constructor(w: number, h: number) {
    this.canvas = makeCanvas(w, h);
    this.ctx = ctx2d(this.canvas);
  }
  touch() { this.version++; }
}

export class Doc {
  w: number;
  h: number;
  layers: Layer[] = []; // bottom → top (background is not in this list)
  bgColor = '#ffffff';
  bgVisible = true;
  active = 0; // index into layers, or -1 for the background
  private listeners = new Set<(kind: string) => void>();

  constructor(w: number, h: number) {
    this.w = w; this.h = h;
  }
  on(f: (kind: string) => void) { this.listeners.add(f); }
  emit(kind: string) { this.listeners.forEach((f) => f(kind)); }

  get activeLayer(): Layer | null { return this.layers[this.active] ?? null; }

  layerBytes() { return this.w * this.h * 4; }
  maxLayers() {
    // Budget derived from device memory; iOS Safari caps total canvas memory hard.
    const gb = (navigator as any).deviceMemory as number | undefined;
    let budget = isIOS() ? 240e6 : Math.min(1.2e9, (gb ?? 4) * 0.22e9);
    budget -= this.layerBytes() * 4; // display, stroke buffer, snapshot, scratch
    return Math.max(3, Math.min(200, Math.floor(budget / this.layerBytes())));
  }

  newLayer(index = this.active + 1): Layer | null {
    if (this.layers.length >= this.maxLayers()) return null;
    const l = new Layer(this.w, this.h);
    this.layers.splice(Math.max(0, index), 0, l);
    this.active = this.layers.indexOf(l);
    return l;
  }
  indexOf(l: Layer) { return this.layers.indexOf(l); }
}

// ---------------------------------------------------------------- history
export interface Cmd { undo(): void; redo(): void; bytes: number }

export class History {
  private stack: Cmd[] = [];
  private pos = 0;
  /** More steps back on a device with more memory (a tablet); the byte limit below still governs. */
  maxSteps = ((navigator as any).deviceMemory ?? 4) >= 6 ? 200 : 100;
  maxBytes = isIOS() ? 220e6 : 600e6;
  onChange: () => void = () => {};

  push(c: Cmd) {
    this.stack.length = this.pos;
    this.stack.push(c);
    this.pos++;
    let bytes = this.stack.reduce((s, x) => s + x.bytes, 0);
    // keep at least 50 steps when memory allows; drop the oldest beyond limits
    while (this.stack.length > this.maxSteps || (bytes > this.maxBytes && this.stack.length > 1)) {
      bytes -= this.stack.shift()!.bytes;
      this.pos--;
    }
    this.onChange();
  }
  get canUndo() { return this.pos > 0; }
  get canRedo() { return this.pos < this.stack.length; }
  undo() { if (!this.canUndo) return false; this.stack[--this.pos].undo(); this.onChange(); return true; }
  redo() { if (!this.canRedo) return false; this.stack[this.pos++].redo(); this.onChange(); return true; }
  clear() { this.stack = []; this.pos = 0; }
}

/** Pixel edit on a rectangle of one layer. `before` must be captured before the edit. */
export function pixelCmd(doc: Doc, layer: Layer, r: Rect, before: ImageData): Cmd {
  let after: ImageData | null = layer.ctx.getImageData(r.x, r.y, r.w, r.h);
  return {
    bytes: before.data.length * 2,
    undo() { layer.ctx.putImageData(before, r.x, r.y); layer.touch(); doc.emit('pixels'); },
    redo() { if (after) layer.ctx.putImageData(after, r.x, r.y); layer.touch(); doc.emit('pixels'); },
  };
}

/** Snapshot of a whole layer as ImageData (JS heap rather than canvas memory). */
export const snap = (l: Layer) => l.ctx.getImageData(0, 0, l.canvas.width, l.canvas.height);

export function replaceLayerPixels(l: Layer, img: ImageData) {
  if (l.canvas.width !== img.width || l.canvas.height !== img.height) {
    freeCanvas(l.canvas);
    l.canvas = makeCanvas(img.width, img.height);
    l.ctx = ctx2d(l.canvas);
  }
  l.ctx.putImageData(img, 0, 0);
  l.touch();
}

/** A hue for a layer that has none: of 24 evenly spread hues, the one farthest from the hues already in the list
 *  (the first is a light blue), so neighbouring layers never look alike. */
export function hueFor(doc: Doc, l: Layer) {
  if (l.hue !== undefined) return l.hue;
  const used = doc.layers.filter((o) => o !== l && o.hue !== undefined).map((o) => o.hue!);
  let best = 205, bd = -1;
  for (let i = 0; i < 24; i++) {
    const h = (205 + i * 15) % 360;
    const d = used.length ? Math.min(...used.map((u) => { const x = Math.abs(u - h) % 360; return Math.min(x, 360 - x); })) : 360 - i;
    if (d > bd) { bd = d; best = h; }
  }
  l.hue = best;
  return best;
}
