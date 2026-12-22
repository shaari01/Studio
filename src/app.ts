// Application controller: state, rendering loop, canvas input and gestures.
import { Doc, Layer, History, snap, replaceLayerPixels, Cmd } from './doc';
import { BRUSHES, KNIVES, PEN_BRUSH, PEN_PRESETS, PenOpts, NEW, fam, toolHas, ROLLERS, loadUnits } from './brushes';
const CHARCOAL: RGB = { r: 18, g: 18, b: 20 };
import { STUDIO } from './config';
import { cutLayer } from './cutter';
import { renderMedia, playing, hitMedia, soundAlpha, scrubBox, animFrame, disposeMedia, speakersReady, mediaLocal, mediaCorners } from './media';
import { renderText, paintText } from './text';
import { freeOf, freeBox, offPaper, hitFree, renderObj } from './free';
import { StrokeEngine, Tool, InPt } from './stroke';
import { View, composite, FloatLayer } from './view';
import { RGB, clamp, makeCanvas, ctx2d, Rect, isTouchDevice, hex, parseHex, rgbStr, defaultSize, uiScale } from './util';
import { P, boxCorners, isAffine, affineOf, drawQuad, inQuad, homography } from './warp';
import { modifiers, wasModifier, markModifier, heldIds } from './mods';
import { ShapeKind, shapeBox, lineEnds, tracePath, isLine, linePoints, lineDash, shapePaths } from './shapes';
import { saveDoc, prefs } from './storage';
import type { UI } from './ui';
import { Shield, ShieldMode } from './shield';

export interface ToolSet { brush: number; size: number; opacity: number; smooth: number }

interface Primary {
  id: number; type: string; mode: 'pending' | 'draw' | 'pick' | 'xform' | 'resize' | 'pan' | 'inert' | 'scrub' | 'shape';
  sx: number; sy: number; t0: number; moved: boolean; buf: InPt[]; timer: number;
  lx: number; ly: number;
}
/** Layers lifted for moving, scaling, turning and distorting: their content box mapped onto the quad q. */
interface Float { layers: Layer[]; box: Rect; q: P[]; distort: boolean; mergeInto?: Layer; /** a ruler shape drawn behind a shield: only its open part settles */ shielded?: boolean; /** a single text: the frame of its own buttons (edit, delete, mirror, turn) */ textMode?: boolean }
const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y });
const addv = (a: P, v: P, k = 1): P => ({ x: a.x + v.x * k, y: a.y + v.y * k });
const dot = (a: P, b: P) => a.x * b.x + a.y * b.y;
const unit = (a: P): P => { const l = Math.hypot(a.x, a.y) || 1; return { x: a.x / l, y: a.y / l }; };
const midp = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

const TAP_MOVE = 6, TAP_MS = 200, HOLD_MS = 450;

export class App {
  doc: Doc;
  history = new History();
  engine: StrokeEngine;
  view = new View();
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  dpr = 1; vw = 0; vh = 0;
  tool: Tool = 'brush';
  // Studio opens with no tool in hand: the full cup waits to be chosen from
  idle = STUDIO;
  /** Studio (orders v8, ch. 6): no tool taken yet since the app opened or the broom swept: the cup stands empty. */
  freshTool = STUDIO;
  /** No colour chosen yet since the app opened or the broom swept: the palette lies bare. */
  freshColour = STUDIO;
  /** Studio: a ruler shape waiting to be dragged out on the paper. */
  shape: ShapeKind | null = null;
  private shapeDrag: { a: P; b: P; shift: boolean; alt: boolean } | null = null;
  tools: Record<Tool, ToolSet>;
  color: RGB;
  recent: string[];
  pen: PenOpts;
  /** Sound layer whose waveform bar is showing. */
  waveFor: Layer | null = null;
  float: Float | null = null;
  /** The shield in force (Studio): where the hand may work, taken from one layer's shapes. Never saved. */
  shield: Shield | null = null;
  /** The red veil of the shield is drawn on a glass of its own above the paper, so filming the screen never sees it. */
  private veilEl: HTMLCanvasElement | null = null;
  resizeMode = false;
  resizeDrag: { x0: number; y0: number; x1: number; y1: number; h: string } | null = null;
  ui!: UI;
  penSeen = false;
  private dirtyRender = true;
  private primary: Primary | null = null;
  private touches = new Map<number, { x: number; y: number; x0: number; y0: number }>();
  private gesture: { a: number; b: number; view: { x: number; y: number; s: number; r: number }; mid: { x: number; y: number }; d: number; ang: number; max: number; t0: number; moved: boolean; lifted?: boolean; ratio?: number } | null = null;
  private gestureLock = false; // fingers still down after a gesture
  private penDownAt = 0;
  private space = false;
  private dirtySave = false;
  private xformGrab: { kind: string; sx: number; sy: number; q0: P[] } | null = null;

  constructor(doc: Doc) {
    this.doc = doc;
    this.canvas = document.getElementById('view') as HTMLCanvasElement;
    // not "desynchronized": that low-latency mode draws straight onto the glass, so a phone could show a frame
    // half drawn (the paper with only its lower layers, or a band missing) — the flashing seen while working
    this.g = this.canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
    this.engine = new StrokeEngine(doc, this.history);
    // a family that this app does not have (charcoal in Sketch) falls back to the first brush
    const def = (g: number, i: number) => (BRUSHES.filter((b) => fam(b) === g)[i] ?? BRUSHES[0]).id;
    const defaults: Record<Tool, ToolSet> = {
      pen: { brush: -1, size: 14, opacity: 1, smooth: STUDIO ? 1 : 0.66 },
      brush: { brush: STUDIO ? def(0, 0) : def(1, 6), size: 10, opacity: 1, smooth: 0.62 },
      pastel: { brush: def(4, 0), size: 22, opacity: 0.95, smooth: 0.5 },
      charcoal: { brush: def(10, 0), size: 18, opacity: 1, smooth: 0.5 },
      paint: { brush: def(2, 0), size: 44, opacity: 1, smooth: 0.6 },
      knife: { brush: 0, size: 36, opacity: 1, smooth: 0.58 },
      // Studio: the blender and the eraser have their own brushes now (orders v8, ch. 3)
      smudge: { brush: STUDIO ? NEW.fingerSoft : def(5, 0), size: 50, opacity: 0.75, smooth: 0.55 },
      eraser: { brush: STUDIO ? NEW.eHard : def(5, 2), size: 40, opacity: 1, smooth: 0.5 },
      cutter: { brush: 0, size: 2, opacity: 1, smooth: 0.6 },
      airbrush: { brush: def(5, 0), size: 60, opacity: 1, smooth: 0.55 },
      sponge: { brush: def(11, 0), size: 40, opacity: 1, smooth: 0.5 },
      marker: { brush: def(12, 2), size: 10, opacity: 1, smooth: 0.55 },
      ruler: { brush: 0, size: 6, opacity: 1, smooth: 0.5 },
      // the roller (orders v8, ch. 4): the brush is the unit; smooth lays the units touching
      roller: { brush: 0, size: 60, opacity: 1, smooth: 1 },
    };
    const saved = prefs.load<Partial<Record<Tool, Partial<ToolSet>>>>('tools', {});
    this.tools = {} as Record<Tool, ToolSet>;
    for (const t of Object.keys(defaults) as Tool[]) this.tools[t] = { ...defaults[t], ...(saved[t] ?? {}) };
    const legacy = prefs.load<number | null>('stab', null); // single smoothing setting of earlier versions
    if (legacy !== null && saved.brush && saved.brush.smooth === undefined) this.tools.brush.smooth = 0.5 + legacy * 0.3;
    for (const t of ['brush', 'pastel', 'charcoal', 'marker', 'paint', 'eraser', 'smudge', 'airbrush', 'sponge'] as Tool[]) {
      const b = BRUSHES[this.tools[t].brush];
      // each tool keeps only its own brush families
      if (!b || !toolHas(t, b.id)) this.tools[t].brush = defaults[t].brush;
    }
    if (!KNIVES[this.tools.knife.brush]) this.tools.knife.brush = 0;
    if (!ROLLERS[this.tools.roller.brush]) this.tools.roller.brush = 0;
    if (STUDIO && this.tool === 'roller') loadUnits();
    // Studio: the pen starts fully smooth (the artist's choice). A pen still at the old default moves to it once.
    if (STUDIO && !prefs.load('penSmooth', false)) { if (this.tools.pen.smooth === 0.66) this.tools.pen.smooth = 1; prefs.save('penSmooth', true); prefs.save('tools', this.tools); }
    // paint is laid opaque now: earlier versions kept it slightly see-through
    if (!prefs.load('opaquePaint', false)) { this.tools.paint.opacity = 1; delete (this.tools.paint as any).mem; prefs.save('opaquePaint', true); }
    const sp: any = prefs.load('pen', {});
    // Studio: the pen starts at the calligrapher's slant, 125° (the artist's choice, request 70). A pen still at the old
    // default (12°) moves to it once; one the artist or a student turned stays as it is.
    if (STUDIO && !prefs.load('pen125', false)) { if (sp.angle === 12) { sp.angle = 125; prefs.save('pen', sp); } prefs.save('pen125', true); }
    this.pen = { ...PEN_PRESETS[0], ...(STUDIO ? { angle: 125 } : {}), ...sp };
    this.color = parseHex(prefs.load('color', '#000000'));
    this.recent = prefs.load('recent', ['#000000']);
    doc.on(() => { this.dirtySave = true; this.requestRender(); });
    this.history.onChange = () => { this.dirtySave = true; };
    this.resize();
    this.view.fit(this.vw, this.vh, doc.w, doc.h, 1);
    // sounds already on the paper are drawn again once the speaker pictures are in
    speakersReady.then(() => { for (const l of this.doc.layers) if (l.media?.kind === 'audio') renderMedia(l); this.requestRender(); });
    addEventListener('resize', () => {
      // the first change of a burst remembers the screen as it was; the paper is fitted once the screen has settled
      if (!this.adaptTimer) this.adaptFrom = { w: this.vw, h: this.vh };
      this.resize(); this.requestRender();
      clearTimeout(this.adaptTimer);
      this.adaptTimer = window.setTimeout(() => { this.adaptTimer = 0; this.adapt(this.adaptFrom.w, this.adaptFrom.h); }, 260);
    });
    this.bindInput();
    this.loop();
    setInterval(() => this.autosave(), 4000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.autosave(true); });
    addEventListener('pagehide', () => this.autosave(true));
  }

  get set() { return this.tools[this.tool]; }
  get brush() {
    if (this.tool === 'knife') return KNIVES[this.set.brush] ?? KNIVES[0];
    if (this.tool === 'roller') return ROLLERS[this.set.brush] ?? ROLLERS[0];
    if (this.tool === 'pen') return PEN_BRUSH; // the pen has no brushes: its width and nib are the settings
    if (this.tool === 'cutter' || this.tool === 'ruler') return PEN_BRUSH;
    return BRUSHES[this.set.brush];
  }
  /** Charcoal is always black, whatever colour is in hand. */
  inkColor(): RGB { return this.tool === 'charcoal' ? CHARCOAL : this.color; }
  savePrefs() {
    prefs.save('tools', this.tools); prefs.save('color', hex(this.color));
    prefs.save('recent', this.recent); prefs.save('pen', this.pen);
  }
  autosave(force = false) {
    if (!this.dirtySave || this.engine.active) return;
    if (!force && this.primary) return;
    this.dirtySave = false;
    saveDoc(this.doc);
  }

  // ---------------------------------------------------------------- render
  resize() {
    this.dpr = Math.min(3, devicePixelRatio || 1);
    this.vw = innerWidth; this.vh = innerHeight;
    this.canvas.width = Math.round(this.vw * this.dpr);
    this.canvas.height = Math.round(this.vh * this.dpr);
  }
  requestRender() { this.dirtyRender = true; this.ui?.refreshDock(); }
  private loop = () => {
    let still = !this.engine.active; // only media are moving: the compositor may reuse its picture of the rest
    if (this.engine.active) { this.engine.flush(); this.dirtyRender = true; }
    const now = performance.now();
    const before = this.dirtyRender;
    for (const l of this.doc.layers) {
      const m = l.media;
      if (!m) continue;
      // drawn live by the compositor: here only whether the screen needs drawing again
      if (m.kind === 'anim') { if (l.visible && animFrame(m, now) !== m.frame) this.dirtyRender = true; continue; }
      // a selected sound or video keeps its button clear; otherwise it fades a moment after the finger leaves
      if (this.floatHas(l)) m.woke = now;
      if (playing(m) || Math.abs((m.shown ?? 1) - soundAlpha(m, now)) > 0.01) this.dirtyRender = true;
    }
    // while something plays, the still layers are kept as one picture (it is drawn again only when one of them
    // changes); otherwise any other change draws everything afresh
    const plays = this.doc.layers.some((l) => l.visible && l.media && l.media.kind !== 'anim' && playing(l.media));
    if ((before && !plays) || this.shapeDrag || this.resizeMode) still = false;
    if (this.dirtyRender) {
      this.dirtyRender = false;
      composite(this.g, this.doc, this.view, this.dpr, this.vw, this.vh, this.floatLayer(), still);
      this.drawVeil();
      this.drawGuides();
      this.drawOverlays();
    }
    requestAnimationFrame(this.loop);
  };
  // ---------------------------------------------------------------- shield
  /** Put a shield on: `in` guards what lies inside the layer's shapes, `out` all that lies outside them. */
  setShield(l: Layer, mode: ShieldMode): boolean {
    this.clearShield(false);
    const doc = this.doc;
    // it needs about a layer and a half (where work may land, its veil, the glass the veil is shown on)
    if (doc.indexOf(l) < 0 || doc.layers.length + 2 > doc.maxLayers()) { this.ui.note('shield: no room'); return false; }
    try { this.shield = new Shield(l, mode, doc); }
    catch (e) { this.shield = null; this.ui.note('shield: ' + e); return false; }
    this.requestRender();
    return true;
  }
  clearShield(refresh = true) {
    if (!this.shield) return;
    this.shield.free(); this.shield = null;
    if (this.veilEl) { this.veilEl.width = this.veilEl.height = 1; this.veilEl.remove(); this.veilEl = null; }
    this.requestRender();
    if (refresh) this.ui?.refreshLayers();
  }
  /** The shield, if it still stands: it falls when its layer is gone or the paper changed size. */
  liveShield(): Shield | null {
    const s = this.shield;
    if (s && (this.doc.indexOf(s.layer) < 0 || s.open.width !== this.doc.w || s.open.height !== this.doc.h)) this.clearShield();
    return this.shield;
  }
  private drawVeil() {
    const s = this.liveShield();
    if (!s) return;
    let c = this.veilEl;
    if (!c) {
      c = this.veilEl = document.createElement('canvas');
      c.id = 'veil';
      this.canvas.after(c);
    }
    if (c.width !== this.canvas.width || c.height !== this.canvas.height) { c.width = this.canvas.width; c.height = this.canvas.height; }
    const g = ctx2d(c);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.setTransform(new DOMMatrix([this.dpr, 0, 0, this.dpr, 0, 0]).multiplySelf(this.view.matrix()));
    s.drawVeil(g, this.doc.w, this.doc.h);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  // ---------------------------------------------------------------- guides (Studio)
  /** 0: none; 1: the two middle lines, upright and across; 2: a grid of squares. Drawn on a glass of their own:
   *  never saved, never filmed, never in the undo steps. */
  guides = 0;
  private guidesEl: HTMLCanvasElement | null = null;
  setGuides(n: number) {
    this.guides = n;
    if (!n && this.guidesEl) { this.guidesEl.width = this.guidesEl.height = 1; this.guidesEl.remove(); this.guidesEl = null; }
    this.requestRender();
  }
  private drawGuides() {
    if (!this.guides) return;
    let c = this.guidesEl;
    if (!c) { c = this.guidesEl = document.createElement('canvas'); c.id = 'guides'; this.canvas.after(c); }
    if (c.width !== this.canvas.width || c.height !== this.canvas.height) { c.width = this.canvas.width; c.height = this.canvas.height; }
    const g = ctx2d(c), W = this.doc.w, H = this.doc.h, k = 1 / this.view.s;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.setTransform(new DOMMatrix([this.dpr, 0, 0, this.dpr, 0, 0]).multiplySelf(this.view.matrix()));
    const xs: number[] = [W / 2], ys: number[] = [H / 2];
    if (this.guides === 2) {
      // squares grown from the middle lines: six across the narrow side
      const cell = Math.min(W, H) / 6;
      for (let x = W / 2 - cell; x > 0.5; x -= cell) xs.push(x);
      for (let x = W / 2 + cell; x < W - 0.5; x += cell) xs.push(x);
      for (let y = H / 2 - cell; y > 0.5; y -= cell) ys.push(y);
      for (let y = H / 2 + cell; y < H - 0.5; y += cell) ys.push(y);
    }
    const lines = (main: boolean) => {
      g.beginPath();
      for (const x of main ? xs.slice(0, 1) : xs.slice(1)) { g.moveTo(x, 0); g.lineTo(x, H); }
      for (const y of main ? ys.slice(0, 1) : ys.slice(1)) { g.moveTo(0, y); g.lineTo(W, y); }
    };
    // fine and quiet, in the blue of the guides in design programs; the middle lines a touch clearer than the squares
    for (const main of [true, false]) {
      lines(main);
      g.lineWidth = (main ? 1.1 : 0.8) * k; g.strokeStyle = main ? 'rgba(0,140,255,.5)' : 'rgba(0,140,255,.3)'; g.stroke();
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  // ---------------------------------------------------------------- the screen turned or grew (Studio)
  private adaptTimer = 0;
  private adaptFrom = { w: 0, h: 0 };
  /** Upright ⇄ on its side, or full screen taken: an untouched paper takes the new screen's size; a painting is
   *  shown whole again when the screen turns. A keyboard (the height alone shrinking) changes nothing. */
  private adapt(w0: number, h0: number) {
    const w = this.vw, h = this.vh;
    const turned = (w > h) !== (w0 > h0), grew = w !== w0 || h > h0 + 40;
    if (!turned && !grew) return;
    const doc = this.doc;
    if (STUDIO && !this.history.canUndo && !this.history.canRedo && !this.float && !this.resizeMode && doc.layers.every((l) => this.isBlankLayer(l))) {
      const s = defaultSize();
      if (s.w !== doc.w || s.h !== doc.h) {
        this.clearShield(false);
        for (const l of doc.layers) { l.canvas.width = s.w; l.canvas.height = s.h; l.touch(); }
        doc.w = s.w; doc.h = s.h;
        this.engine.resize(); doc.emit('resize'); doc.emit('layers');
      }
      this.view.fit(w, h, doc.w, doc.h, 1);
    } else if (turned) this.view.fit(w, h, doc.w, doc.h, 0.96);
    else return;
    if (turned) this.ui.closePanels();
    this.ui.refreshLayers();
    this.requestRender();
  }

  // ---------------------------------------------------------------- the broom (Studio)
  private blankAt = new Map<number, number>();
  /** Nothing on the layer and nothing brought onto it (checked on a small copy, remembered per version). */
  isBlankLayer(l: Layer) {
    if (l.media || l.text || l.obj) return false;
    if (this.blankAt.get(l.id) === l.version) return true;
    const c = makeCanvas(64, 64), g = ctx2d(c, { willReadFrequently: true });
    g.drawImage(l.canvas, 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data;
    c.width = c.height = 1;
    for (let i = 3; i < d.length; i += 4) if (d[i]) return false;
    this.blankAt.set(l.id, l.version);
    return true;
  }
  /** Nothing left to sweep: a single empty layer. */
  swept() { const L = this.doc.layers; return L.length === 1 && this.isBlankLayer(L[0]); }
  /** As when the app was first opened: one empty layer on white paper the size of the screen. */
  pristine() {
    const d = this.doc, s = defaultSize();
    return this.swept() && d.bgColor.toLowerCase() === '#ffffff' && d.bgVisible && d.w === s.w && d.h === s.h;
  }
  /** First sweep: every layer goes, one empty layer stays. One step back with two fingers brings them all again. */
  sweep() {
    const doc = this.doc;
    this.commitFloat(); this.clearShield(false); this.waveFor = null;
    // the tabs as at the first opening: the cup empty, the palette bare (orders v8, ch. 6)
    this.freshTool = this.freshColour = true; this.ui.refreshCupNow();
    const old = doc.layers.slice(), oa = doc.active;
    const fresh = new Layer(doc.w, doc.h);
    const run = () => {
      for (const l of doc.layers) l.media?.el.pause();
      doc.layers.splice(0, doc.layers.length, fresh);
      doc.active = oa < 0 ? -1 : 0; doc.emit('layers'); this.requestRender();
    };
    run();
    this.history.push({
      bytes: old.length * doc.layerBytes(),
      undo: () => { fresh.media?.el.pause(); doc.layers.splice(0, doc.layers.length, ...old); doc.active = oa; doc.emit('layers'); this.ui.refreshLayers(); this.requestRender(); },
      redo: () => { run(); this.ui.refreshLayers(); },
    });
  }
  /** Second sweep: back to the very start: white paper the size of this screen, seen whole, nothing to undo. */
  restart() {
    const doc = this.doc, s = defaultSize();
    this.commitFloat(); this.clearShield(false); this.waveFor = null;
    this.freshTool = this.freshColour = true; this.ui.refreshCupNow();
    for (const l of doc.layers) { if (l.media) disposeMedia(l.media); }
    this.history.clear(); this.history.onChange();
    const fresh = new Layer(s.w, s.h);
    for (const l of doc.layers) { l.canvas.width = l.canvas.height = 1; }
    doc.layers.splice(0, doc.layers.length, fresh);
    doc.active = doc.active < 0 ? -1 : 0;
    doc.w = s.w; doc.h = s.h; doc.bgColor = '#ffffff'; doc.bgVisible = true;
    this.setGuides(0);
    this.view.fit(this.vw, this.vh, doc.w, doc.h, 1);
    this.engine.resize(); doc.emit('resize'); doc.emit('layers');
    this.requestRender();
  }

  private floatLayer(): FloatLayer | null {
    const f = this.float;
    return f ? { layers: f.layers, box: f.box, q: f.q, m: isAffine(f.q) ? affineOf(f.box, f.q) : null } : null;
  }

  private handleDot(g: CanvasRenderingContext2D, x: number, y: number, r = 7, round = true, warm = false) {
    const d = this.dpr;
    r *= uiScale.k; // larger on a tablet, with the rest of the interface
    g.save();
    g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 5 * d; g.shadowOffsetY = 1.5 * d;
    const gr = g.createRadialGradient((x - r * 0.35) * d, (y - r * 0.4) * d, 0, x * d, y * d, r * d);
    if (warm) { gr.addColorStop(0, '#fff4dc'); gr.addColorStop(0.55, '#ffc35a'); gr.addColorStop(1, '#c77a12'); }
    else { gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.55, '#e3e6ec'); gr.addColorStop(1, '#8e96a3'); }
    g.fillStyle = gr;
    g.beginPath();
    if (round) g.arc(x * d, y * d, r * d, 0, Math.PI * 2);
    else g.roundRect((x - r) * d, (y - r) * d, 2 * r * d, 2 * r * d, 3 * d);
    g.fill();
    g.restore();
  }
  private poly(g: CanvasRenderingContext2D, pts: { x: number; y: number }[]) {
    const d = this.dpr;
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x * d, p.y * d) : g.moveTo(p.x * d, p.y * d))); g.closePath();
    g.lineWidth = 3 * d; g.strokeStyle = 'rgba(0,0,0,.45)'; g.setLineDash([]); g.stroke();
    g.lineWidth = 1.4 * d; g.strokeStyle = '#fff'; g.setLineDash([6 * d, 4 * d]); g.stroke(); g.setLineDash([]);
  }
  xformHandles() {
    const c = this.float!.q.map((p) => this.view.toScreen(p.x, p.y));
    return { corners: c, edges: [0, 1, 2, 3].map((i) => midp(c[i], c[(i + 1) % 4])) };
  }
  resizeHandles() {
    const r = this.resizeDrag ?? { x0: 0, y0: 0, x1: this.doc.w, y1: this.doc.h };
    const S = (x: number, y: number) => this.view.toScreen(x, y);
    const mx = (r.x0 + r.x1) / 2, my = (r.y0 + r.y1) / 2;
    return {
      rect: [S(r.x0, r.y0), S(r.x1, r.y0), S(r.x1, r.y1), S(r.x0, r.y1)],
      handles: { nw: S(r.x0, r.y0), n: S(mx, r.y0), ne: S(r.x1, r.y0), e: S(r.x1, my), se: S(r.x1, r.y1), s: S(mx, r.y1), sw: S(r.x0, r.y1), w: S(r.x0, my) } as Record<string, { x: number; y: number }>,
    };
  }
  private drawOverlays() {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (this.float) {
      const h = this.xformHandles(), dist = this.float.distort;
      if (this.float.textMode) { this.drawTextFrame(g, h.corners, this.textButtons(h.corners)); return this.drawRest(g); }
      this.poly(g, h.corners);
      // round corners scale and turn; in distort mode every handle becomes a square that pulls its point
      h.corners.forEach((p) => this.handleDot(g, p.x, p.y, dist ? 7.5 : 8.5, !dist, dist));
      h.edges.forEach((p) => this.handleDot(g, p.x, p.y, 5.5, false, dist));
    }
    this.drawRest(g);
  }
  /** The text's second frame: a fine dashed line, and at its corners edit (top left), delete (top right), mirror (bottom right), scale and turn (bottom left). */
  /** The text's buttons sit just outside its corners, so they never hide small words. */
  private textButtons(c: { x: number; y: number }[]) {
    const m = { x: (c[0].x + c[2].x) / 2, y: (c[0].y + c[2].y) / 2 };
    return c.map((p) => { const v = sub(p, m), L = Math.hypot(v.x, v.y) || 1; return { x: p.x + (v.x / L) * 15 * uiScale.k, y: p.y + (v.y / L) * 15 * uiScale.k }; });
  }
  private drawTextFrame(g: CanvasRenderingContext2D, c: { x: number; y: number }[], bt: { x: number; y: number }[]) {
    const d = this.dpr;
    g.save();
    g.beginPath(); c.forEach((p, i) => (i ? g.lineTo(p.x * d, p.y * d) : g.moveTo(p.x * d, p.y * d))); g.closePath();
    g.lineWidth = 3 * d; g.strokeStyle = 'rgba(255,255,255,.75)'; g.stroke();
    g.lineWidth = 1.4 * d; g.strokeStyle = '#5c5c60'; g.setLineDash([4 * d, 4 * d]); g.stroke(); g.setLineDash([]);
    const icon = (p: { x: number; y: number }, draw: () => void) => {
      g.save(); g.translate(p.x * d, p.y * d); g.scale(d * uiScale.k, d * uiScale.k);
      g.fillStyle = 'rgba(255,255,255,.92)'; g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 4;
      g.beginPath(); g.arc(0, 0, 15, 0, Math.PI * 2); g.fill(); g.shadowColor = 'transparent';
      g.strokeStyle = '#38383c'; g.fillStyle = '#38383c'; g.lineWidth = 2.2; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); draw(); g.restore();
    };
    // pencil
    icon(bt[0], () => { g.rotate(-Math.PI / 4); g.rect(-8, -3.5, 14, 7); g.moveTo(6, -3.5); g.lineTo(6, 3.5); g.moveTo(-8, -3.5); g.lineTo(-12, 0); g.lineTo(-8, 3.5); g.stroke(); });
    // ×
    icon(bt[1], () => { g.moveTo(-6, -6); g.lineTo(6, 6); g.moveTo(6, -6); g.lineTo(-6, 6); g.stroke(); });
    // mirror: two triangles back to back
    icon(bt[2], () => { g.moveTo(-1.5, -7); g.lineTo(-1.5, 7); g.lineTo(-9, 7); g.closePath(); g.moveTo(1.5, -7); g.lineTo(1.5, 7); g.lineTo(9, 7); g.closePath(); g.stroke(); });
    // scale and turn: a diagonal double arrow
    icon(bt[3], () => { g.moveTo(-6, -6); g.lineTo(6, 6); g.moveTo(-6, -6); g.lineTo(-6, -1); g.moveTo(-6, -6); g.lineTo(-1, -6); g.moveTo(6, 6); g.lineTo(6, 1); g.moveTo(6, 6); g.lineTo(1, 6); g.stroke(); });
    g.restore();
  }
  private drawRest(g: CanvasRenderingContext2D) {
    if (this.shapeDrag && this.shape) {
      const d = this.dpr, S = this.shapeDrag;
      g.save();
      g.setTransform(new DOMMatrix([d, 0, 0, d, 0, 0]).multiplySelf(this.view.matrix()));
      this.paintShape(g, S);
      g.restore();
    }
    if (this.engine.active && this.tool === 'cutter' && this.engine.cutPts.length > 1) {
      const d = this.dpr;
      g.beginPath();
      this.engine.cutPts.forEach((q, i) => { const p = this.view.toScreen(q.x, q.y); i ? g.lineTo(p.x * d, p.y * d) : g.moveTo(p.x * d, p.y * d); });
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.lineWidth = 3.2 * d; g.strokeStyle = 'rgba(0,0,0,.5)'; g.setLineDash([]); g.stroke();
      g.lineWidth = 1.6 * d; g.strokeStyle = '#ff4d4d'; g.setLineDash([7 * d, 5 * d]); g.stroke(); g.setLineDash([]);
    }
    if (this.resizeMode) {
      const r = this.resizeHandles();
      this.poly(g, r.rect);
      for (const [k, p] of Object.entries(r.handles)) this.handleDot(g, p.x, p.y, k.length === 2 ? 9 : 7, k.length === 2);
    }
  }

  // ---------------------------------------------------------------- sound: waves beside the play button, scrubbed by finger
  /** The playing sound whose waves lie under document point (x, y), with the time there (0..1). */
  private waveAt(cx: number, cy: number): { l: Layer; t: number } | null {
    const p = this.view.toDoc(cx, cy);
    for (const l of this.doc.layers) {
      const m = l.media;
      // a sound's waves while it plays; a video's time line while it can be seen, playing or not
      if (!m || m.kind === 'anim' || !l.visible || (m.kind === 'video' ? soundAlpha(m) < 0.15 : !playing(m))) continue;
      const q = mediaLocal(m, p.x, p.y), r = scrubBox(m);
      const slack = r.h * 0.4;
      if (q.x >= r.x - slack && q.x <= r.x + r.w + slack && q.y >= r.y - slack && q.y <= r.y + r.h + slack) return { l, t: clamp((q.x - r.x) / r.w) };
    }
    return null;
  }
  private scrubTo(x: number, y: number) {
    const l = this.waveFor, m = l?.media;
    if (!l || !m || !isFinite(m.el.duration)) return;
    const p = this.view.toDoc(x, y), q = mediaLocal(m, p.x, p.y), r = scrubBox(m);
    m.el.currentTime = clamp((q.x - r.x) / r.w) * m.el.duration;
    m.woke = performance.now();
    // a stopped video shows the chosen moment once the browser has found it
    if (!playing(m)) m.el.addEventListener('seeked', () => { renderMedia(l); this.requestRender(); }, { once: true });
    this.requestRender();
  }
  /** Tap on a video or sound: play / pause. */
  private toggleMedia(l: Layer) {
    const m = l.media!;
    m.woke = performance.now();
    if (playing(m)) m.el.pause();
    else {
      for (const o of this.doc.layers) if (o !== l && o.media && playing(o.media)) { o.media.el.pause(); renderMedia(o); }
      m.el.play().catch(() => {});
      m.el.onpause = m.el.onended = () => { renderMedia(l); this.requestRender(); };
    }
    this.waveFor = playing(m) ? l : null;
    setTimeout(() => { renderMedia(l); this.requestRender(); }, 40);
    this.requestRender();
  }
  /** Mirror a text: left-right, then upside down, then both, then as typed again. */
  private flipText(l: Layer) {
    const t0 = l.text;
    if (!t0) return;
    const t1 = { ...t0, flip: ((t0.flip ?? 0) + 1) % 4 };
    const set = (x: typeof t0) => { l.text = x; renderText(l); this.doc.emit('pixels'); this.requestRender(); };
    set(t1);
    this.history.push({ bytes: 0, undo: () => set(t0), redo: () => set(t1) });
  }
  mediaLayerAt(x: number, y: number): Layer | null {
    for (let i = this.doc.layers.length - 1; i >= 0; i--) {
      const l = this.doc.layers[i];
      if (l.visible && l.media && l.media.kind !== 'anim' && hitMedia(l.media, x, y)) return l;
    }
    return null;
  }

  // ---------------------------------------------------------------- feedback
  flashIcon(kind: 'undo' | 'redo' | 'lock' | 'eye' | 's-save') { this.ui.toast(kind); }

  undo() { if (this.ui.layersHeld()) { this.flashIcon('lock'); return; } this.commitFloat(); if (this.history.undo()) { this.flashIcon('undo'); this.afterHistory(); } }
  redo() { if (this.ui.layersHeld()) { this.flashIcon('lock'); return; } this.commitFloat(); if (this.history.redo()) { this.flashIcon('redo'); this.afterHistory(); } }
  private afterHistory() {
    if (this.doc.active >= this.doc.layers.length) this.doc.active = this.doc.layers.length - 1;
    this.engine.resize();
    this.ui.refreshLayers();
    this.requestRender();
  }

  private lastShape: ShapeKind = 'line';
  /** Sketch: a second tap opens the settings. Studio: the tools cup handles the settings; this only takes the tool. */
  setTool(t: Tool) {
    this.commitFloat(); this.endResize();
    if (STUDIO) {
      // the roller's units are fetched as soon as it is taken, so its first line is never empty
      if (t === 'roller') loadUnits();
      this.tool = t; this.idle = false; this.freshTool = false; this.shape = t === 'ruler' ? this.lastShape : null;
      this.ui.refreshTools(); this.ui.refreshPads();
      return;
    }
    if (this.tool === t && !this.idle && !this.shape) {
      if (STUDIO && this.ui.brushesOpen()) { this.ui.closePanels(); this.idle = true; this.ui.refreshTools(); return; }
      this.ui.toggleBrushes(); return;
    }
    this.tool = t; this.idle = false; this.shape = null;
    this.ui.closePanels();
    this.ui.refreshTools();
  }
  /** Arm a ruler shape (null to put the ruler away). */
  armShape(k: ShapeKind | null) {
    this.commitFloat(); this.endResize();
    if (k) { this.tool = 'ruler'; this.idle = false; this.freshTool = false; this.lastShape = k; }
    this.shape = k;
    this.ui.refreshTools(); this.ui.refreshPads();
  }
  /** Studio: no tool in hand (a double tap on the tools cup). */
  putDown() {
    this.commitFloat(); this.endResize();
    this.idle = true; this.shape = null;
    this.ui.closePanels(); this.ui.refreshTools();
  }

  useColor(c: RGB, remember = false) {
    this.color = c;
    if (this.freshColour) { this.freshColour = false; this.ui?.refreshDock(); }
    // a selected text or sound takes the colour chosen
    if (STUDIO && this.float) {
      for (const l of this.float.layers) {
        if (l.text) { l.text = { ...l.text, color: { ...c } }; renderText(l); this.doc.emit('pixels'); }
        else if (l.media && l.media.kind !== 'anim') { l.media.color = { ...c }; renderMedia(l); this.doc.emit('pixels'); }
      }
    }
    if (remember) {
      const h = hex(c);
      this.recent = [h, ...this.recent.filter((x) => x !== h)].slice(0, 9);
    }
    this.ui.refreshColor();
    this.savePrefs();
  }

  // ---------------------------------------------------------------- layer transform (tap to select)
  layerAt(x: number, y: number): number {
    const xi = Math.floor(x), yi = Math.floor(y);
    if (xi < 0 || yi < 0 || xi >= this.doc.w || yi >= this.doc.h) {
      // beside the paper only the free pieces kept there (a picture, a page, a video…) can be taken
      for (let i = this.doc.layers.length - 1; i >= 0; i--) { const l = this.doc.layers[i]; if (l.visible && hitFree(l, x, y)) return i; }
      return -2;
    }
    for (let i = this.doc.layers.length - 1; i >= 0; i--) {
      const l = this.doc.layers[i];
      if (!l.visible) continue;
      if (l.ctx.getImageData(xi, yi, 1, 1).data[3] > 10) return i;
    }
    return -1;
  }
  contentBox(l: Layer): Rect | null {
    const k = Math.max(1, Math.ceil(Math.max(this.doc.w, this.doc.h) / 512));
    const w = Math.ceil(this.doc.w / k), h = Math.ceil(this.doc.h / k);
    const c = makeCanvas(w, h), g = ctx2d(c, { willReadFrequently: true });
    g.drawImage(l.canvas, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 2) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < 0) return null;
    const X0 = Math.max(0, (x0 - 1) * k), Y0 = Math.max(0, (y0 - 1) * k);
    return { x: X0, y: Y0, w: Math.min(this.doc.w, (x1 + 2) * k) - X0, h: Math.min(this.doc.h, (y1 + 2) * k) - Y0 };
  }
  /** Lift layer i for transforming; with add (a Shift finger) it joins the layers already lifted. */
  startFloat(i: number, add = false) {
    const l = this.doc.layers[i];
    if (!l) return;
    if (this.ui.layersHeld()) { this.flashIcon('lock'); return; }
    const prev = this.float?.layers ?? [];
    if (add && this.float && prev.includes(l)) return;
    if (add && this.float && l.locked) { this.flashIcon('lock'); return; } // the others stay in hand
    this.commitFloat();
    this.doc.active = i;
    if (l.locked) { this.ui.refreshLayers(); this.flashIcon('lock'); return; }
    let layers = [l];
    if (add) layers = [...prev.filter((x) => this.doc.indexOf(x) >= 0 && !x.locked), l];
    layers = layers.filter((x) => !x.locked); // a locked layer never moves, whatever else is taken
    let box: Rect | null = null;
    for (const x of layers) {
      const b = freeOf(x) ? freeBox(x) : this.contentBox(x);
      if (!b) continue;
      if (!box) box = { ...b };
      else { const x1 = Math.max(box.x + box.w, b.x + b.w), y1 = Math.max(box.y + box.h, b.y + b.h); box.x = Math.min(box.x, b.x); box.y = Math.min(box.y, b.y); box.w = x1 - box.x; box.h = y1 - box.y; }
    }
    if (box) this.float = { layers, box, q: boxCorners(box), distort: false };
    this.ui.refreshLayers();
    this.requestRender();
  }
  /** Lay a placed piece into the layer under it, as one undoable step. */
  private settle(f: Float, still: boolean) {
    const doc = this.doc, tmp = f.layers[0], target = f.mergeInto!;
    const m = still ? new DOMMatrix() : isAffine(f.q) ? affineOf(f.box, f.q) : null;
    if (tmp.obj && m && doc.indexOf(tmp) >= 0 && offPaper(tmp, doc.w, doc.h, m)) {
      // a picture let go partly or wholly beside the paper keeps its own layer, whole, and stays in sight there
      tmp.obj.m = m.multiply(tmp.obj.m); renderObj(tmp);
      const i = doc.indexOf(tmp);
      doc.active = i;
      this.history.push({
        bytes: tmp.obj.src.width * tmp.obj.src.height * 4,
        undo: () => { doc.layers.splice(doc.indexOf(tmp), 1); doc.active = Math.min(doc.indexOf(target), doc.layers.length - 1); doc.emit('layers'); },
        redo: () => { doc.layers.splice(i, 0, tmp); doc.active = i; doc.emit('layers'); },
      });
      doc.emit('layers');
      this.ui.refreshLayers();
      return;
    }
    const ti = doc.indexOf(tmp);
    if (ti >= 0) doc.layers.splice(ti, 1);
    if (doc.indexOf(target) < 0) return;
    const before = snap(target);
    // a ruler shape behind a shield: laid first on a sheet of its own, where only its open part is kept
    const sh = f.shielded ? this.liveShield() : null;
    const sheet = sh ? makeCanvas(doc.w, doc.h) : null;
    const g = sheet ? ctx2d(sheet) : target.ctx;
    g.save(); g.imageSmoothingQuality = 'high';
    if (tmp.obj && m) { g.setTransform(m.multiply(tmp.obj.m)); g.drawImage(tmp.obj.src, 0, 0); }
    else if (still) g.drawImage(tmp.canvas, 0, 0);
    else if (m) { g.setTransform(m); g.drawImage(tmp.canvas, 0, 0); }
    else drawQuad(g, tmp.canvas, f.box, f.q, 32);
    g.restore();
    if (sh && sheet) { sh.keepOpen(g, { x: 0, y: 0, w: doc.w, h: doc.h }); target.ctx.drawImage(sheet, 0, 0); sheet.width = sheet.height = 1; }
    tmp.canvas.width = tmp.canvas.height = 1; delete tmp.obj;
    const after = snap(target);
    target.touch();
    doc.active = doc.indexOf(target);
    this.history.push({ bytes: before.data.length * 2, undo() { replaceLayerPixels(target, before); doc.emit('pixels'); }, redo() { replaceLayerPixels(target, after); doc.emit('pixels'); } });
    doc.emit('layers');
    this.ui.refreshLayers();
  }
  /** Merge the layers in hand into the lowest of them, in their order, as one undoable step. */
  mergeSelected() {
    const f = this.float, doc = this.doc;
    const chosen = (f?.layers ?? []).filter((l) => doc.indexOf(l) >= 0 && !l.locked && !(l.media && l.media.kind !== 'anim'))
      .sort((a, b) => doc.indexOf(a) - doc.indexOf(b));
    if (chosen.length < 2) { this.ui.toast('lock'); return; }
    this.commitFloat();
    const base = chosen[0], rest = chosen.slice(1);
    const before = snap(base), was = { obj: base.obj, text: base.text, drawnAt: base.drawnAt, kind: base.kind, opacity: base.opacity };
    const at = rest.map((l) => doc.indexOf(l));
    const g = base.ctx;
    // the lowest layer keeps its look: its own opacity is laid into its pixels first
    if (base.opacity < 1) {
      const t = makeCanvas(doc.w, doc.h); ctx2d(t).drawImage(base.canvas, 0, 0);
      g.clearRect(0, 0, doc.w, doc.h); g.globalAlpha = base.opacity; g.drawImage(t, 0, 0); g.globalAlpha = 1; t.width = t.height = 1;
    }
    for (const l of rest) if (l.visible) { g.globalAlpha = l.opacity; g.drawImage(l.canvas, 0, 0); }
    g.globalAlpha = 1;
    delete base.obj; delete base.text; base.kind = undefined; base.opacity = 1;
    base.touch();
    const after = snap(base);
    for (const l of rest) doc.layers.splice(doc.indexOf(l), 1);
    doc.active = doc.indexOf(base);
    const ui = this.ui;
    this.history.push({
      bytes: before.data.length * 2 + rest.length * doc.layerBytes(),
      undo: () => {
        rest.forEach((l, k) => doc.layers.splice(at[k], 0, l));
        replaceLayerPixels(base, before); Object.assign(base, was);
        if (was.drawnAt !== undefined) base.drawnAt = base.version;
        doc.active = doc.indexOf(base); doc.emit('layers'); ui.refreshLayers();
      },
      redo: () => {
        for (const l of rest) doc.layers.splice(doc.indexOf(l), 1);
        replaceLayerPixels(base, after); delete base.obj; delete base.text; base.kind = undefined; base.opacity = 1;
        doc.active = doc.indexOf(base); doc.emit('layers'); ui.refreshLayers();
      },
    });
    doc.emit('layers');
    this.ui.refreshLayers();
    this.requestRender();
  }
  floatHas(l: Layer) { return !!this.float?.layers.includes(l); }
  commitFloat() {
    const f = this.float;
    if (!f) return;
    this.float = null;
    this.requestRender();
    const q0 = boxCorners(f.box);
    const still = f.q.every((p, i) => Math.hypot(p.x - q0[i].x, p.y - q0[i].y) < 0.01);
    // the shield was taken where its layer stood: moved, it no longer fits, so it falls
    if (!still && this.shield && f.layers.includes(this.shield.layer)) this.clearShield();
    if (f.mergeInto) { this.settle(f, still); return; }
    if (still) return;
    const m = isAffine(f.q) ? affineOf(f.box, f.q) : null;
    const undo: (() => void)[] = [], redo: (() => void)[] = [];
    let bytes = 0;
    const doc = this.doc;
    for (const l of f.layers) {
      if (l.locked) continue;
      if (l.text && m) {
        // text keeps its words: it is moved and turned, then drawn again sharp
        const t0 = l.text, t1 = { ...t0, m: (() => { const x = m.multiply(new DOMMatrix(t0.m)); return [x.a, x.b, x.c, x.d, x.e, x.f]; })() };
        const set = (x: typeof t0) => { l.text = x; renderText(l); doc.emit('pixels'); };
        set(t1);
        undo.push(() => set(t0)); redo.push(() => set(t1));
        continue;
      }
      // pulled out of shape: from now on it is a picture, made from its words (not from its copy on the paper, which
      // lacks whatever lay beside the paper), so not a line of it is lost (the artist's note)
      const words = l.text && !m && freeOf(l) === 'text' ? l.text : null;
      if (l.text) delete l.text;
      if (l.obj && freeOf(l) === 'obj' && m) {
        // a kept picture moves whole, beside the paper too
        const o = l.obj, m0 = o.m, m1 = m.multiply(m0);
        const set = (x: DOMMatrix) => { if (!l.obj) l.obj = o; o.m = x; renderObj(l); doc.emit('pixels'); };
        set(m1);
        undo.push(() => set(m0)); redo.push(() => set(m1));
        continue;
      }
      if (l.obj) delete l.obj; // pulled out of shape: from now on it is a picture
      if (l.media) {
        // moved, turned, scaled or slanted: its matrix; pulled into perspective (or already so): its four corners,
        // carried through the frame's own map, so a sound, a video or a moving picture keeps playing in its new shape
        const med = l.media, m0 = med.m, q0 = med.q;
        let m1 = m0, q1 = q0;
        if (m && !q0) m1 = m.multiply(m0);
        else {
          const H = homography(f.q), b = f.box;
          const map = (p: P) => (m ? (({ x, y }) => ({ x, y }))(m.transformPoint(new DOMPoint(p.x, p.y))) : H((p.x - b.x) / b.w, (p.y - b.y) / b.h));
          q1 = mediaCorners(med).map(map);
        }
        const set = (x: DOMMatrix, q?: P[]) => { med.m = x; med.q = q; renderMedia(l); doc.emit('pixels'); };
        set(m1, q1);
        undo.push(() => set(m0, q0)); redo.push(() => set(m1, q1));
        continue;
      }
      const before = snap(l);
      const B = f.box, own = words && B.w * B.h < 6e7;
      const tmp = own ? makeCanvas(Math.ceil(B.w), Math.ceil(B.h)) : makeCanvas(doc.w, doc.h), tg = ctx2d(tmp);
      if (own) paintText(tg, words!, new DOMMatrix().translateSelf(-B.x, -B.y));
      else tg.drawImage(l.canvas, 0, 0);
      l.ctx.clearRect(0, 0, doc.w, doc.h);
      l.ctx.save(); l.ctx.imageSmoothingQuality = 'high';
      if (m) { l.ctx.setTransform(m); l.ctx.drawImage(tmp, 0, 0); }
      else drawQuad(l.ctx, tmp, own ? { x: 0, y: 0, w: B.w, h: B.h } : B, f.q, 32);
      l.ctx.restore();
      tmp.width = tmp.height = 1;
      const after = snap(l);
      l.touch();
      bytes += before.data.length * 2;
      undo.push(() => replaceLayerPixels(l, before)); redo.push(() => replaceLayerPixels(l, after));
    }
    if (!undo.length) return;
    doc.emit('pixels');
    this.history.push({ bytes, undo() { undo.forEach((u) => u()); doc.emit('pixels'); }, redo() { redo.forEach((r) => r()); doc.emit('pixels'); } });
    this.ui.refreshLayers();
  }

  // ---------------------------------------------------------------- ruler shapes
  private lineWidth() { return Math.max(1, this.tools.ruler.size); }
  private traceShape(g: CanvasRenderingContext2D, S: { a: P; b: P; shift: boolean; alt: boolean }) {
    if (isLine(this.shape!)) {
      const [p, q] = lineEnds(S.a, S.b, S.shift, S.alt);
      const pts = linePoints(this.shape!, p, q, this.lineWidth());
      g.beginPath();
      const rr = this.shape === 'zigzag' ? this.shapeRound() : 0;
      if (rr > 0 && pts.length > 2) {
        // smooth: each bend of the zigzag rounds off evenly
        const seg = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        g.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) g.arcTo(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, rr * seg * 0.45);
        g.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      } else pts.forEach((r, i) => (i ? g.lineTo(r.x, r.y) : g.moveTo(r.x, r.y)));
      if (pts.length === 2) g.lineTo(q.x + 0.01, q.y);
    } else tracePath(g, this.shape!, shapeBox(this.shape!, S.a, S.b, S.shift, S.alt), this.shapeRound());
  }
  /** The ruler's smooth ↔ rough: left of the middle the corners stay sharp, right of it they round off evenly. */
  private shapeRound() { return Math.max(0, (this.tools.ruler.smooth - 0.5) * 2); }
  private paintShape(g: CanvasRenderingContext2D, S: { a: P; b: P; shift: boolean; alt: boolean }) {
    g.globalAlpha = this.tools.ruler.opacity;
    g.fillStyle = g.strokeStyle = rgbStr(this.color);
    const P = isLine(this.shape!) ? null : shapePaths(this.shape!, shapeBox(this.shape!, S.a, S.b, S.shift, S.alt), this.shapeRound());
    if (P) {
      if (P.fill) g.fill(P.fill);
      if (P.stroke) { g.lineWidth = Math.max(1, P.lw); g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(P.stroke); }
      g.globalAlpha = 1;
      return;
    }
    this.traceShape(g, S);
    if (isLine(this.shape!)) {
      const w = this.lineWidth();
      g.lineCap = this.shape === 'dashed' ? 'butt' : 'round'; g.lineJoin = this.tools.ruler.smooth < 0.5 ? 'miter' : 'round'; g.lineWidth = w;
      g.setLineDash(lineDash(this.shape!, w)); g.stroke(); g.setLineDash([]);
    } else g.fill();
    g.globalAlpha = 1;
  }
  private placeShape() {
    const S = this.shapeDrag; this.shapeDrag = null;
    if (!S || !this.shape || Math.hypot(S.b.x - S.a.x, S.b.y - S.a.y) * this.view.s < 4) { this.requestRender(); return; }
    const sh = this.liveShield(), t = this.doc.layers[this.doc.active];
    const own = !t || !!t.media || !!t.text || t.locked || !t.visible; // the shape will get a layer of its own
    this.placeOnLayer((l) => {
      l.ctx.save(); this.paintShape(l.ctx, S); l.ctx.restore();
      // on a layer of its own the shape is trimmed at once; laid into the layer in hand, when it settles
      if (sh && own) sh.keepOpen(l.ctx, { x: 0, y: 0, w: this.doc.w, h: this.doc.h });
    });
    if (sh && this.float?.mergeInto) this.float.shielded = true;
  }
  /**
   * New content (a shape, a picture, text…) goes onto the layer in hand: it floats above it for placing,
   * and settles into it when the frame is let go. Only when that layer cannot take it does it get its own layer.
   */
  placeOnLayer(fill: (l: Layer) => void): Layer | null {
    const doc = this.doc;
    this.commitFloat(); this.endResize();
    const target = doc.layers[doc.active];
    if (!target || target.media || target.text || target.locked || !target.visible) {
      const l = doc.newLayer(doc.active + 1);
      if (!l) { this.ui.flashPlus(); return null; }
      fill(l); if (l.drawnAt !== l.version) l.touch();
      const i = doc.indexOf(l);
      this.history.push({
        bytes: doc.w * doc.h * 4,
        undo: () => { doc.layers.splice(doc.indexOf(l), 1); doc.active = Math.min(i - 1, doc.layers.length - 1); doc.emit('layers'); },
        redo: () => { doc.layers.splice(i, 0, l); doc.active = i; doc.emit('layers'); },
      });
      doc.emit('layers');
      this.startFloat(i);
      return l;
    }
    const tmp = new Layer(doc.w, doc.h);
    const ti = doc.indexOf(target) + 1;
    doc.layers.splice(ti, 0, tmp);
    fill(tmp); if (tmp.drawnAt !== tmp.version) tmp.touch();
    this.startFloat(ti);
    if (!this.float) { doc.layers.splice(doc.indexOf(tmp), 1); doc.active = doc.indexOf(target); doc.emit('layers'); return null; }
    this.float.mergeInto = target;
    doc.emit('layers');
    return target;
  }


  // ---------------------------------------------------------------- canvas resize from the background layer
  startResize() { if (this.ui.layersHeld()) { this.flashIcon('lock'); return; } this.commitFloat(); this.resizeMode = true; this.requestRender(); }
  endResize() { if (this.resizeMode) { this.resizeMode = false; this.resizeDrag = null; this.ui.dimLabel(null); this.requestRender(); } }
  maxSide() { return isTouchDevice() ? 4096 : 8192; }
  applyResize(x0: number, y0: number, x1: number, y1: number) {
    const nw = Math.round(x1 - x0), nh = Math.round(y1 - y0), dx = -Math.round(x0), dy = -Math.round(y0);
    if (nw === this.doc.w && nh === this.doc.h && dx === 0 && dy === 0) return;
    const doc = this.doc, app = this;
    const ow = doc.w, oh = doc.h;
    const olds = doc.layers.map((l) => ({ l, img: snap(l) }));
    // the free pieces (a text, a kept picture, a video or a sound) move with the paper's own pixels, or their place
    // and their copy on the paper part ways (a text pulled out of shape then lost its first lines: the artist's note)
    const frees = doc.layers.map((l) => ({ l, k: freeOf(l) }));
    const shiftFree = (sx: number, sy: number) => {
      for (const { l, k } of frees) {
        if (l.text) { const m = l.text.m; l.text = { ...l.text, m: [m[0], m[1], m[2], m[3], m[4] + sx, m[5] + sy] }; }
        if (l.obj) l.obj.m = new DOMMatrix().translateSelf(sx, sy).multiply(l.obj.m);
        if (l.media) { l.media.m = new DOMMatrix().translateSelf(sx, sy).multiply(l.media.m); if (l.media.q) l.media.q = l.media.q.map((p) => ({ x: p.x + sx, y: p.y + sy })); }
        if (k === 'text' || k === 'obj') l.drawnAt = l.version;
      }
    };
    const run = () => {
      for (const l of doc.layers) {
        const c = makeCanvas(nw, nh), g = ctx2d(c);
        g.drawImage(l.canvas, dx, dy);
        l.canvas.width = l.canvas.height = 1;
        l.canvas = c; l.ctx = g; l.touch();
      }
      shiftFree(dx, dy);
      doc.w = nw; doc.h = nh;
      app.shiftView(dx, dy);
      app.engine.resize(); doc.emit('resize');
    };
    const cmd: Cmd = {
      bytes: olds.reduce((s, o) => s + o.img.data.length, 0),
      undo() {
        doc.w = ow; doc.h = oh;
        olds.forEach((o) => replaceLayerPixels(o.l, o.img));
        shiftFree(-dx, -dy);
        app.shiftView(-dx, -dy);
        app.engine.resize(); doc.emit('resize');
      },
      redo: run,
    };
    run();
    this.history.push(cmd);
    this.ui.refreshLayers();
  }
  shiftView(dx: number, dy: number) {
    // keep the artwork where it was on screen when the origin moves
    const a = this.view.toScreen(0, 0), b = this.view.toScreen(-dx, -dy);
    this.view.x += b.x - a.x; this.view.y += b.y - a.y;
    this.requestRender();
  }

  // ---------------------------------------------------------------- sampling (eyedropper)
  private sampleCanvas = makeCanvas(1, 1);
  private sampleCtx = ctx2d(this.sampleCanvas, { willReadFrequently: true });
  sample(x: number, y: number): RGB | null {
    if (x < 0 || y < 0 || x >= this.doc.w || y >= this.doc.h) return null;
    const g = this.sampleCtx;
    g.globalAlpha = 1;
    g.fillStyle = this.doc.bgVisible ? this.doc.bgColor : '#ffffff'; g.fillRect(0, 0, 1, 1);
    for (const l of this.doc.layers) if (l.visible) { g.globalAlpha = l.opacity; g.drawImage(l.canvas, Math.floor(x), Math.floor(y), 1, 1, 0, 0, 1, 1); }
    const d = g.getImageData(0, 0, 1, 1).data;
    return { r: d[0], g: d[1], b: d[2] };
  }

  // ---------------------------------------------------------------- input
  private inPt(e: PointerEvent): InPt {
    const r = this.view.toDoc(e.clientX, e.clientY);
    let p = 1, tilt = 0, az = 0;
    if (e.pointerType === 'pen') {
      p = e.pressure || 0.01;
      const alt = (e as any).altitudeAngle as number | undefined;
      if (alt !== undefined) tilt = 1 - alt / (Math.PI / 2);
      else tilt = clamp(Math.hypot(e.tiltX || 0, e.tiltY || 0) / 90);
      az = (e as any).azimuthAngle ?? Math.atan2(e.tiltY || 0, e.tiltX || 0);
      tilt = clamp((tilt - 0.42) / 0.5);
    }
    return { x: r.x, y: r.y, p, tilt, az, t: e.timeStamp };
  }

  private targetLayer(): Layer | null {
    const d = this.doc;
    if (this.ui.layersHeld()) { this.flashIcon('lock'); return null; } // watching only
    if (d.active < 0 || !d.layers[d.active]) {
      if (!d.layers.length) { d.newLayer(0); this.ui.refreshLayers(); }
      d.active = 0; this.ui.refreshLayers();
    }
    let l = d.layers[d.active];
    if (l.text && this.tool === 'cutter') delete l.text; // cut: the words become a picture
    // a kept picture is never painted on (the paint goes onto a fresh layer above it, so it moves alone); the knife cuts it
    if (freeOf(l) === 'obj' && this.tool === 'cutter') delete l.obj;
    if (STUDIO && l.text && !l.media && this.liveShield() && !l.locked && l.visible && this.tool !== 'cutter') {
      // behind a shield the words themselves are painted on: from here they are a picture (undo brings them back)
      const t = l.text, k = l.kind, doc = this.doc;
      const flat = () => { delete l.text; if (k === 'text') delete l.kind; doc.emit('layers'); };
      const back = () => { l.text = t; if (k !== undefined) l.kind = k; renderText(l); doc.emit('layers'); };
      flat();
      this.history.push({ bytes: 0, undo: back, redo: flat });
      this.ui.refreshLayers();
    }
    if ((l.media || l.text || l.obj) && this.tool !== 'cutter') {
      // a video, sound, text or kept picture is not painted on: the stroke goes onto a fresh layer above it
      const n = d.newLayer(d.active + 1);
      if (!n) { this.flashIcon('lock'); return null; }
      const i = d.indexOf(n);
      this.history.push({ bytes: 0, undo: () => { d.layers.splice(d.indexOf(n), 1); d.active = Math.min(i - 1, d.layers.length - 1); d.emit('layers'); }, redo: () => { d.layers.splice(i, 0, n); d.active = i; d.emit('layers'); } });
      this.ui.refreshLayers();
      l = n;
    }
    if (l.locked) { this.flashIcon('lock'); return null; }
    if (!l.visible) { this.flashIcon('eye'); return null; }
    return l;
  }

  private beginStroke(pr: Primary): boolean {
    const l = this.targetLayer();
    if (!l) { pr.mode = 'inert'; return false; }
    this.ui.closePanels();
    const set = this.set;
    this.engine.begin(l, this.tool, this.brush, { size: set.size, opacity: set.opacity, smooth: set.smooth, pen: this.pen }, this.inkColor(), this.view.s, pr.type === 'pen', STUDIO ? this.liveShield() : null);
    pr.mode = 'draw';
    for (const q of pr.buf) this.engine.add(q);
    pr.buf = [];
    return true;
  }
  private endStroke() {
    if (!this.engine.active) return;
    if (this.tool === 'cutter') {
      this.engine.end();
      const l = this.doc.activeLayer;
      const pts = this.engine.cutPts;
      this.engine.cutPts = [];
      if (l && !l.locked && !l.media) {
        const r = cutLayer(this.doc, l, pts, Math.max(1.5, 1.6 / this.view.s));
        if (r) { this.history.push(r.cmd); this.ui.refreshLayers(); }
      }
      this.requestRender();
      return;
    }
    const changed = this.engine.end();
    if (changed && this.tool !== 'eraser' && this.tool !== 'smudge') {
      const h = hex(this.color);
      if (this.recent[0] !== h) this.useColor(this.color, true);
    }
    this.doc.emit('pixels');
    this.ui.refreshThumbs();
    this.requestRender();
  }

  private bindInput() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e, false));
    c.addEventListener('pointercancel', (e) => this.up(e, true));
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
    document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || e.target === c) e.preventDefault(); }, { passive: false });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : e.deltaMode ? 0.05 : 0.0018));
      this.view.zoomAt(k, e.clientX, e.clientY);
      this.requestRender();
    }, { passive: false });
    addEventListener('keydown', (e) => this.key(e, true));
    addEventListener('keyup', (e) => this.key(e, false));
  }

  private key(e: KeyboardEvent, down: boolean) {
    // typing in a text box or a layer's name: the keys are letters, not shortcuts
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.code === 'Space') { this.space = down; e.preventDefault(); return; }
    if (!down) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); this.redo(); return; }
    if (mod && k === 's') { e.preventDefault(); this.ui.openExport(); return; }
    if (mod) return;
    if (k === 'b') this.setTool('brush');
    else if (k === 'e') this.setTool('eraser');
    else if (k === 's') this.setTool('smudge');
    else if (k === '[' || k === ']') {
      const s = this.set; s.size = clamp(s.size * (k === ']' ? 1.15 : 1 / 1.15), 1, 1000);
      this.ui.refreshPads(); this.savePrefs();
    } else if (k === 'escape') { this.ui.closePanels(); this.commitFloat(); this.endResize(); }
    else if (k === 'enter') { this.commitFloat(); this.endResize(); }
  }

  private down(e: PointerEvent) {
    const c = this.canvas;
    if (e.pointerType === 'pen') { this.penSeen = true; this.penDownAt = e.timeStamp; }
    // palm rejection: while a pen is in contact, ignore fingers entirely
    if (e.pointerType === 'touch' && this.primary?.type === 'pen') return;
    try { c.setPointerCapture(e.pointerId); } catch { /* ignore */ }

    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
      if (this.touches.size >= 2) {
        const pr = this.primary;
        // a finger landing while another works a handle or a shape is a modifier, not a gesture
        // …unless both landed together on a picked piece: that is a two-finger tap (undo) or a pinch, not a modifier
        if (pr && pr.mode === 'xform' && pr.type === 'touch' && !pr.moved && e.timeStamp - pr.t0 < 260) {
          clearTimeout(pr.timer); this.xformGrab = null; this.primary = null;
          this.startGesture(e.timeStamp); return;
        }
        if (pr && (pr.mode === 'xform' || pr.mode === 'shape')) { markModifier(e.pointerId); return; }
        // a finger already resting still, and a new one on a handle or drawing a shape: the resting one is the modifier
        const wants = STUDIO && (this.shape || (this.float && this.hitXform(e.clientX, e.clientY)));
        const G = this.gesture;
        if (wants && pr && pr.type === 'touch' && pr.mode === 'pending' && !pr.moved && e.timeStamp - pr.t0 > 220 && !G) {
          clearTimeout(pr.timer); markModifier(pr.id); this.primary = null;
        } else if (wants && G && !G.moved && !G.lifted && e.timeStamp - G.t0 > 220) {
          // two fingers resting (Shift+Alt) and a third on a handle or drawing a shape
          for (const id of this.touches.keys()) if (id !== e.pointerId) markModifier(id);
          this.gesture = null;
        } else { this.startGesture(e.timeStamp); return; }
      } else if (this.gestureLock) return;
    } else if (e.pointerType === 'pen') {
      // a pen landing on the canvas wins over any resting palm
      this.touches.clear(); this.gesture = null; this.gestureLock = false;
      if (this.primary && this.primary.type === 'touch') this.dropPrimary(true);
    }
    if (this.primary) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;

    const pr: Primary = { id: e.pointerId, type: e.pointerType, mode: 'pending', sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, t0: e.timeStamp, moved: false, buf: [], timer: 0 };
    this.primary = pr;
    // a touch on the paper (or beside it) puts away whatever list is open: tools, colours, layers
    this.ui.closePanels();

    if ((e.pointerType === 'mouse' && e.button === 1) || this.space) { pr.mode = 'pan'; return; }
    if (e.altKey) { pr.mode = 'pick'; this.pickAt(e.clientX, e.clientY, true); return; }

    {
      // a finger on a sound wakes its button; on its running waves it moves through the music
      const w = this.waveAt(e.clientX, e.clientY);
      if (w) { this.waveFor = w.l; pr.mode = 'scrub'; this.scrubTo(e.clientX, e.clientY); return; }
      const d = this.view.toDoc(e.clientX, e.clientY), ml = this.mediaLayerAt(d.x, d.y);
      if (ml?.media) ml.media.woke = performance.now();
    }
    // transform handles take priority
    if (this.float) {
      const hit = this.hitXform(e.clientX, e.clientY);
      if (hit) {
        pr.mode = 'xform';
        this.xformGrab = { kind: hit, sx: e.clientX, sy: e.clientY, q0: this.float.q.map((p) => ({ ...p })) };
        return;
      }
    }
    if (this.resizeMode) {
      const h = this.hitResize(e.clientX, e.clientY);
      if (h) {
        pr.mode = 'resize';
        this.resizeDrag = { x0: 0, y0: 0, x1: this.doc.w, y1: this.doc.h, h };
        return;
      }
    }
    pr.buf.push(...this.coalesced(e));
    pr.timer = window.setTimeout(() => {
      if (this.primary === pr && pr.mode === 'pending' && !pr.moved) {
        // a long press on a video or sound selects it for moving and scaling
        const d = this.view.toDoc(pr.lx, pr.ly), ml = this.mediaLayerAt(d.x, d.y);
        if (ml) { pr.mode = 'inert'; this.waveFor = null; this.startFloat(this.doc.indexOf(ml)); return; }
        // no eyedropper while arranging, or while the finger may be a modifier for the layer list
        if (this.idle || this.shape || this.ui.layersOpen() || heldIds([pr.id]).length) { pr.mode = 'inert'; return; }
        pr.mode = 'pick';
        this.pickAt(pr.lx, pr.ly, true);
      }
    }, HOLD_MS);
  }

  private coalesced(e: PointerEvent): InPt[] {
    const list = (e.getCoalescedEvents?.() ?? []) as PointerEvent[];
    return (list.length ? list : [e]).map((x) => this.inPt(x));
  }

  private canDraw(pr: Primary) { return !(pr.type === 'touch' && this.penSeen); }

  private move(e: PointerEvent) {
    if (e.pointerType === 'touch' && this.touches.has(e.pointerId)) {
      const t = this.touches.get(e.pointerId)!;
      t.x = e.clientX; t.y = e.clientY;
      if (this.gesture) { this.updateGesture(); return; }
    }
    const pr = this.primary;
    if (!pr || pr.id !== e.pointerId) return;
    const dx = e.clientX - pr.lx, dy = e.clientY - pr.ly;
    pr.lx = e.clientX; pr.ly = e.clientY;
    if (Math.hypot(e.clientX - pr.sx, e.clientY - pr.sy) > TAP_MOVE) pr.moved = true;
    switch (pr.mode) {
      case 'pending':
        pr.buf.push(...this.coalesced(e));
        if (pr.moved) {
          clearTimeout(pr.timer);
          if (wasModifier(pr.id)) { pr.mode = 'inert'; return; }
          if (STUDIO && this.shape) {
            this.commitFloat(); this.endResize();
            pr.mode = 'shape';
            const a = this.view.toDoc(pr.sx, pr.sy);
            this.shapeDrag = { a, b: this.view.toDoc(e.clientX, e.clientY), shift: false, alt: false };
            this.dragShape(e.clientX, e.clientY);
            return;
          }
          if (STUDIO && this.idle) { pr.mode = 'pan'; this.view.x += e.clientX - pr.sx; this.view.y += e.clientY - pr.sy; this.requestRender(); return; }
          if (!this.canDraw(pr)) { pr.mode = 'inert'; return; }
          this.commitFloat(); this.endResize();
          this.beginStroke(pr);
        }
        break;
      case 'draw':
        for (const q of this.coalesced(e)) this.engine.add(q);
        break;
      case 'pick': this.pickAt(e.clientX, e.clientY, false); break;
      case 'scrub': this.scrubTo(e.clientX, e.clientY); break;
      case 'pan': this.view.x += dx; this.view.y += dy; this.requestRender(); break;
      case 'xform': this.dragXform(e.clientX, e.clientY); break;
      case 'shape': this.dragShape(e.clientX, e.clientY); break;
      case 'resize': this.dragResize(e.clientX, e.clientY); break;
    }
  }

  private up(e: PointerEvent, cancelled: boolean) {
    if (e.pointerType === 'touch' && this.touches.has(e.pointerId)) {
      this.touches.delete(e.pointerId);
      if (this.gesture) {
        this.gesture.lifted = true;
        if (this.touches.size === 0) this.finishGesture(e.timeStamp);
        return;
      }
      if (this.touches.size === 0) this.gestureLock = false;
    }
    const pr = this.primary;
    if (!pr || pr.id !== e.pointerId) return;
    clearTimeout(pr.timer);
    this.primary = null;
    if (cancelled) { if (pr.mode === 'draw') { this.engine.cancel(); this.requestRender(); } this.ui.loupe(null); return; }
    const dt = e.timeStamp - pr.t0;
    if (wasModifier(pr.id) && (pr.mode === 'pending' || pr.mode === 'inert')) { this.requestRender(); return; }
    switch (pr.mode) {
      case 'pending':
        if (!pr.moved && dt < TAP_MS && pr.type !== 'pen') this.tap(pr.sx, pr.sy);
        else if (STUDIO && (this.idle || this.shape)) { /* nothing to lay down */ }
        else if (this.canDraw(pr)) {
          // a short press: one dab
          this.commitFloat(); this.endResize();
          if (this.beginStroke(pr)) this.endStroke();
        }
        break;
      case 'draw': this.endStroke(); break;
      case 'pick': this.pickAt(e.clientX, e.clientY, false, true); break;
      case 'xform': {
        // a tap on a handle switches between scaling and distorting; a text has its own frame between the two
        const k = this.xformGrab?.kind, f = this.float;
        const tap = STUDIO && !pr.moved && dt < 350 && k && k !== 'move' && f;
        this.xformGrab = null;
        if (tap && f.textMode) {
          const l = f.layers[0];
          if (k === 'c0') { import('./text').then((t) => t.editText(this, l)); break; }
          if (k === 'c1') { this.ui.removeLayer(l); break; }
          if (k === 'c2') { this.flipText(l); break; }
          f.textMode = false; f.distort = true; break;
        }
        // orders v8, ch. 5: video, moving pictures and sound may be distorted like every other layer
        if (tap) {
          const isText = f.layers.length === 1 && !!f.layers[0].text;
          if (isText && !f.distort) f.textMode = true; else f.distort = !f.distort;
        }
        break;
      }
      case 'shape': this.placeShape(); break;
      case 'resize': {
        const r = this.resizeDrag!; this.resizeDrag = null; this.ui.dimLabel(null);
        this.applyResize(r.x0, r.y0, r.x1, r.y1);
        break;
      }
    }
    this.requestRender();
  }

  private dropPrimary(cancelStroke: boolean) {
    const pr = this.primary;
    if (!pr) return;
    clearTimeout(pr.timer);
    if (pr.mode === 'draw') { cancelStroke ? this.engine.cancel() : this.endStroke(); }
    if (pr.mode === 'pick') this.ui.loupe(null);
    if (pr.mode === 'resize') { this.resizeDrag = null; this.ui.dimLabel(null); }
    if (pr.mode === 'shape') this.shapeDrag = null;
    this.primary = null;
    this.requestRender();
  }

  private tap(x: number, y: number) {
    const p = this.view.toDoc(x, y);
    if (this.float) {
      // with a Shift finger a tap adds another layer to the selection; otherwise a tap outside ends the transform
      if (STUDIO && modifiers().shift) { const i = this.layerAt(p.x, p.y); if (i >= 0) { this.startFloat(i, true); return; } }
      this.commitFloat();
      return;
    }
    if (this.resizeMode) { this.endResize(); return; }
    const ml = this.mediaLayerAt(p.x, p.y);
    if (ml) { this.toggleMedia(ml); return; }
    const i = this.layerAt(p.x, p.y);
    if (i >= 0) this.startFloat(i, STUDIO && modifiers(this.primary ? [this.primary.id] : []).shift);
  }

  private dragShape(x: number, y: number) {
    const S = this.shapeDrag;
    if (!S) return;
    const m = modifiers(this.primary ? [this.primary.id] : []);
    S.b = this.view.toDoc(x, y); S.shift = m.shift; S.alt = m.alt;
    this.requestRender();
  }

  // ---- eyedropper
  private pickOld: RGB | null = null;
  private pickAt(x: number, y: number, first: boolean, done = false) {
    if (first) this.pickOld = { ...this.color };
    const p = this.view.toDoc(x, y);
    const c = this.sample(p.x, p.y);
    if (c) this.color = c;
    if (done) {
      this.ui.loupe(null);
      if (c) this.useColor(c, true);
      return;
    }
    this.ui.loupe({ x, y: y - 70, now: this.color, old: this.pickOld! });
    this.ui.refreshColor();
  }

  // ---- multi-finger gestures
  private startGesture(t: number) {
    // a second finger: whatever the first finger began is undone without a trace
    if (this.primary && this.primary.type === 'touch') this.dropPrimary(true);
    const ids = [...this.touches.keys()];
    const a = this.touches.get(ids[0])!, b = this.touches.get(ids[1])!;
    const max = Math.max(this.gesture?.max ?? 0, this.touches.size);
    const keep = this.gesture;
    this.gesture = {
      a: ids[0], b: ids[1], view: { x: this.view.x, y: this.view.y, s: this.view.s, r: this.view.r },
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d: Math.hypot(b.x - a.x, b.y - a.y) || 1, ang: Math.atan2(b.y - a.y, b.x - a.x),
      max, t0: keep?.t0 ?? t, moved: keep?.moved ?? false,
    };
  }
  private updateGesture() {
    const G = this.gesture!;
    const a = this.touches.get(G.a), b = this.touches.get(G.b);
    for (const t of this.touches.values()) if (Math.hypot(t.x - t.x0, t.y - t.y0) > 12) G.moved = true;
    if (!a || !b || !G.moved || G.lifted) return;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1, ang = Math.atan2(b.y - a.y, b.x - a.x);
    const v = this.view, v0 = G.view;
    // doc point under the initial midpoint stays under the fingers
    v.x = v0.x; v.y = v0.y; v.s = v0.s; v.r = v0.r;
    const pd = v.toDoc(G.mid.x, G.mid.y);
    G.ratio = d / G.d;
    v.s = Math.min(64, Math.max(0.03, v0.s * (d / G.d)));
    let r = v0.r + (ang - G.ang);
    const snapTo = Math.round(r / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(r - snapTo) < 0.07) r = snapTo;
    v.r = r;
    const c = Math.cos(r), n = Math.sin(r);
    v.x = mid.x - (pd.x * c - pd.y * n) * v.s;
    v.y = mid.y - (pd.x * n + pd.y * c) * v.s;
    this.requestRender();
  }
  private finishGesture(t: number) {
    const G = this.gesture!;
    this.gesture = null;
    if (!G.moved && t - G.t0 < 450) {
      if (G.max === 2) this.undo();
      else if (G.max === 3) this.redo();
      else if (G.max >= 4) this.ui.openExport();
    } else if (G.max === 2 && G.moved && t - G.t0 < 340 && Math.abs(Math.log(G.ratio ?? 1)) > 0.16) {
      // a quick pinch in or out snaps the artwork back to fit the screen
      this.fitView(true);
    }
  }

  fitView(animate = false) {
    const target = new View();
    target.fit(this.vw, this.vh, this.doc.w, this.doc.h, 1);
    if (!animate) { Object.assign(this.view, { x: target.x, y: target.y, s: target.s, r: 0 }); this.requestRender(); return; }
    const v = this.view, from = { x: v.x, y: v.y, s: v.s, r: v.r };
    let dr = -from.r; while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2;
    const t0 = performance.now(), D = 260;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / D), e = 1 - Math.pow(1 - k, 3);
      v.x = from.x + (target.x - from.x) * e; v.y = from.y + (target.y - from.y) * e;
      v.s = from.s + (target.s - from.s) * e; v.r = from.r + dr * e;
      this.requestRender();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---- transform dragging
  private hitXform(x: number, y: number): string | null {
    const h = this.xformHandles();
    const K = uiScale.k, near = (p: { x: number; y: number }, r = 24) => Math.hypot(p.x - x, p.y - y) < r * K;
    if (this.float?.textMode) { const bt = this.textButtons(h.corners); for (let i = 0; i < 4; i++) if (near(bt[i], 22)) return 'c' + i; }
    else for (let i = 0; i < 4; i++) if (near(h.corners[i])) return 'c' + i;
    if (!this.float?.textMode) for (let i = 0; i < 4; i++) if (near(h.edges[i], 20)) return 'e' + i;
    const d = this.view.toDoc(x, y);
    if (inQuad(this.float!.q, d.x, d.y)) return 'move';
    // a little slack round the frame
    const pad = 14 * K;
    for (let i = 0; i < 4; i++) {
      const a = h.corners[i], b = h.corners[(i + 1) % 4], ab = sub(b, a), t = clamp(dot(sub({ x, y }, a), ab) / (dot(ab, ab) || 1));
      if (Math.hypot(a.x + ab.x * t - x, a.y + ab.y * t - y) < pad) return 'move';
    }
    return null;
  }
  /**
   * Corners scale and turn in proportion; sides stretch freely (in proportion with a Shift finger).
   * In distort mode a corner moves alone (with Shift, it and its partner move apart in perspective);
   * a side moves its edge (with Shift, it slides along itself: skew).
   */
  private dragXform(x: number, y: number) {
    const G = this.xformGrab!, f = this.float!, q0 = G.q0;
    const a = this.view.toDoc(G.sx, G.sy), b = this.view.toDoc(x, y);
    const d = sub(b, a);
    const m = modifiers(this.primary ? [this.primary.id] : []);
    let q = q0.map((p) => ({ ...p }));
    if (f.textMode && G.kind !== 'move' && G.kind !== 'c3') return;
    if (G.kind === 'move') q = q0.map((p) => addv(p, d));
    else if (G.kind[0] === 'c') {
      const i = +G.kind[1];
      if (!f.distort) {
        const c = { x: (q0[0].x + q0[1].x + q0[2].x + q0[3].x) / 4, y: (q0[0].y + q0[1].y + q0[2].y + q0[3].y) / 4 };
        const A = sub(q0[i], c), B = sub(addv(q0[i], d), c);
        const k = Math.hypot(B.x, B.y) / (Math.hypot(A.x, A.y) || 1);
        let th = Math.atan2(B.y, B.x) - Math.atan2(A.y, A.x);
        const step = m.shift ? Math.PI / 12 : Math.PI / 4, sn = Math.round(th / step) * step;
        if (m.shift || Math.abs(th - sn) < 0.04) th = sn;
        const cs = Math.cos(th) * k, sn2 = Math.sin(th) * k;
        q = q0.map((p) => { const v = sub(p, c); return { x: c.x + v.x * cs - v.y * sn2, y: c.y + v.x * sn2 + v.y * cs }; });
      } else if (!m.shift) q[i] = addv(q0[i], d);
      else {
        const iv = [3, 2, 1, 0][i], ih = [1, 0, 3, 2][i];
        const v = unit(sub(q0[iv], q0[i])), hh = unit(sub(q0[ih], q0[i]));
        const dv = dot(d, v), dh = dot(d, hh);
        if (Math.abs(dv) >= Math.abs(dh)) { q[i] = addv(q0[i], v, dv); q[iv] = addv(q0[iv], v, -dv); }
        else { q[i] = addv(q0[i], hh, dh); q[ih] = addv(q0[ih], hh, -dh); }
      }
    } else {
      const i = +G.kind[1], j = (i + 1) % 4, oi = (i + 2) % 4, oj = (i + 3) % 4;
      if (!f.distort) {
        const mO = midp(q0[oi], q0[oj]), u = sub(midp(q0[i], q0[j]), mO), t = dot(d, u) / (dot(u, u) || 1);
        if (!m.shift) { q[i] = addv(q0[i], u, t); q[j] = addv(q0[j], u, t); }
        else q = q0.map((p) => addv(mO, sub(p, mO), 1 + t));
      } else if (!m.shift) { q[i] = addv(q0[i], d); q[j] = addv(q0[j], d); }
      else { const e = unit(sub(q0[j], q0[i])), t = dot(d, e); q[i] = addv(q0[i], e, t); q[j] = addv(q0[j], e, t); }
    }
    f.q = q;
    this.requestRender();
  }

  // ---- canvas size dragging
  private hitResize(x: number, y: number): string | null {
    const h = this.resizeHandles().handles;
    let best: string | null = null, bd = 26 * uiScale.k;
    for (const [k, p] of Object.entries(h)) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  private dragResize(x: number, y: number) {
    const r = this.resizeDrag!, p = this.view.toDoc(x, y), M = this.maxSide(), MIN = 16;
    const h = r.h;
    if (h.includes('w')) r.x0 = Math.round(clamp(p.x, r.x1 - M, r.x1 - MIN));
    if (h.includes('e')) r.x1 = Math.round(clamp(p.x, r.x0 + MIN, r.x0 + M));
    if (h.includes('n')) r.y0 = Math.round(clamp(p.y, r.y1 - M, r.y1 - MIN));
    if (h.includes('s')) r.y1 = Math.round(clamp(p.y, r.y0 + MIN, r.y0 + M));
    const W = r.x1 - r.x0, H = r.y1 - r.y0;
    const txt = h.length === 2 ? `${W}\n${H}` : h === 'e' || h === 'w' ? `${W}` : `${H}`;
    this.ui.dimLabel({ x: x + 26, y: y - 34, text: txt });
    this.requestRender();
  }
}
