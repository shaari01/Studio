// Text-free interface: tool column, colour drop, size/opacity pads and glass panels.
import type { App } from './app';
import { Layer, Cmd, hueFor } from './doc';
import { BRUSHES, KNIVES, PEN_PRESETS, PEN_BRUSH, TOOL_GROUPS, GROUP_COUNT, fam, loadStamps, toolBrushes, getTip, UNITS, UNIT_PARTS, loadUnits, unitImg } from './brushes';
import { previewStroke, Tool, Painter, PenWalker } from './stroke';
import { STUDIO } from './config';
import { createMedia, renderMedia } from './media';
import * as I from './icons';
import { tintAll, cupWithTool, tintedUrl } from './tint';
import { preloadRibbons, ribbonReady } from './ribbon';
import { SHAPES, BASIC_SHAPES, ShapeKind, isLine } from './shapes';
import { modifiers, wasModifier } from './mods';
import { RGB, HSV, hsvToRgb, rgbToHsv, rgbStr, hex, parseHex, shade, clamp, makeCanvas, ctx2d, roundRgb, uiScale } from './util';
import { renderObj } from './free';
import { makePng, makeJpg, makePsd, makePdf, deliver, saveToDevice, canShareFile } from './exporter';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};
const btn = (svg: string, cls = '') => { const b = el('button', 'ib ' + cls, svg); b.type = 'button'; return b; };

/** Pointer helper that distinguishes a tap from a drag and from a long press. */
function onTap(e: HTMLElement, tap: () => void, long?: () => void) {
  let t0 = 0, x = 0, y = 0, timer = 0, fired = false;
  e.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation(); t0 = ev.timeStamp; x = ev.clientX; y = ev.clientY; fired = false;
    if (long) timer = window.setTimeout(() => { fired = true; long(); }, 500);
  });
  e.addEventListener('pointerup', (ev) => {
    clearTimeout(timer);
    if (!fired && Math.hypot(ev.clientX - x, ev.clientY - y) < 12 && ev.timeStamp - t0 < 700) tap();
  });
  e.addEventListener('pointercancel', () => clearTimeout(timer));
}

/** Studio on a tablet: the whole interface is drawn larger, by one factor (a phone keeps 1, untouched).
 *  Inside it, sizes and places are in its own units: a screen distance is divided by K. */
export let K = 1;
// Studio (the law, docs/orders.md ch. 1): every measure of the interface is a share of the screen's short side. One
// scale does it: the interface is drawn in units of 1/404 of that side (the tabs together are 48.5% of it), so a phone
// and a tablet, upright or on its side, show the same proportions. Sketch keeps its own sizes.
const uiFactor = () => (STUDIO ? Math.min(innerWidth, innerHeight) / 404 : 1);
const z = (v: number) => v / K;
/** Pixels per unit of the interface: the screen's own, times K on a tablet, so drawn pictures stay sharp there too. */
const udpr = (cap: number) => Math.min(cap, devicePixelRatio || 1) * K;

export class UI {
  root = document.getElementById('ui')!;
  private toolBtns = {} as Record<Tool, HTMLButtonElement>;
  private layersBtn!: HTMLButtonElement;
  private drop!: HTMLButtonElement;
  private padH!: HTMLDivElement; private padV!: HTMLDivElement;
  private num = el('div', 'num');
  private preview = el('div');
  private brushes = el('div', 'panel');
  private colors = el('div', 'panel');
  private layers = el('div', 'panel');
  private exp = el('div', 'panel');
  private scrim = el('div');
  private toastEl = el('div');
  private loupeEl = el('div');
  private dim = el('div', 'num');
  private hsv: HSV;
  private base: RGB;
  private menuFor: Layer | 'bg' | null = null;

  constructor(private app: App) {
    this.hsv = rgbToHsv(app.color);
    this.base = { ...app.color };
    const zoom = () => { K = uiScale.k = uiFactor(); this.root.style.zoom = K === 1 ? '' : String(K); this.root.style.setProperty('--k', String(K)); this.root.classList.toggle('wide', innerWidth > innerHeight); this.root.style.setProperty('--vh', z(innerHeight) + 'px'); this.root.style.setProperty('--vw', z(innerWidth) + 'px'); };
    zoom();
    addEventListener('resize', () => { const k = K; zoom(); if (k !== K) { this.previews.clear(); this.kprev.clear(); this.closePanels(); } });
    this.buildTools();
    this.buildPads();
    this.buildBrushes();
    this.buildColors();
    this.buildLayers();
    this.buildExport();
    this.preview.id = 'preview';
    this.toastEl.id = 'toast';
    this.loupeEl.id = 'loupe'; this.loupeEl.innerHTML = '<div></div><div></div>';
    this.root.append(this.num, this.preview, this.toastEl, this.loupeEl, this.dim);
    this.refreshTools(); this.refreshColor(); this.refreshPads();
    // the knife marks are fetched once the app is up, so they do not compete with the first screen
    if (STUDIO) setTimeout(() => { if ('requestIdleCallback' in window) (window as any).requestIdleCallback(() => preloadRibbons()); else preloadRibbons(); }, 2500);
    // the pictures under the background are fetched once the app is up, so its buttons show at once when opened
    if (STUDIO) setTimeout(() => { for (const n of ['broom', 'ready', 'grid', 'bgfill', 'eye', 'eyeoff']) { const im = new Image(); im.src = `ui/${n}.webp`; } tintedUrl('bgfill', this.app.color).catch(() => {}); }, 1800);
  }
  brushesOpen() { return this.brushes.classList.contains('open'); }
  layersOpen() { return this.layers.classList.contains('open'); }

  // ---------------------------------------------------------------- tools
  private buildTools() {
    if (STUDIO) { this.buildDock(); this.buildInstall(); return; }
    // Sketch: a column at the right edge. Studio: a compact row along the top, starting from the right.
    const col = el('div', STUDIO ? 'tools row' : 'tools');
    this.layersBtn = btn(I.iconLayers());
    onTap(this.layersBtn, () => this.togglePanel(this.layers, () => this.refreshLayers()));
    col.append(this.layersBtn, el('div', 'sep'));
    const mk: [Tool, string][] = STUDIO
      ? (['pen', 'brush', 'paint', 'knife', 'smudge', 'eraser', 'cutter'] as Tool[]).map((t) => [t, t === 'cutter' ? I.pic(t) : I.tpic(t)])
      : [['brush', I.iconBrush()], ['smudge', I.iconSmudge()], ['eraser', I.iconEraser()]];
    for (const [t, svg] of mk) {
      const b = btn(svg);
      onTap(b, () => this.app.setTool(t));
      this.toolBtns[t] = b; col.append(b);
    }
    if (STUDIO) {
      // the ruler: squares, circles, triangles and straight lines
      this.rulerBtn = btn(I.pic('ruler'));
      onTap(this.rulerBtn, () => this.toggleRuler());
      col.append(this.rulerBtn);
    }
    this.drop = btn(''); this.drop.id = 'drop';
    if (STUDIO) {
      // the palette, its paint in the colour in hand; it can be pushed off to the right
      this.drop.innerHTML = I.tpic('palette');
      this.drop.classList.add('palette');
    }
    onTap(this.drop, () => this.togglePanel(this.colors, () => this.drawWheel()));
    this.root.append(col, this.drop);
    this.hideable(col, STUDIO ? 'up' : 'right', '', () => this.closeRuler());
    if (STUDIO) this.hideable(this.drop, 'right', 'pal');
    this.buildInstall();
  }

  // ---------------------------------------------------------------- Studio dock: easel, palette, tools cup
  private dock = el('div');
  private cup!: HTMLButtonElement;
  private toolGrid = el('div', 'panel');
  private shapeGrid = el('div', 'shapegrid');
  /** The tools column, top to bottom. Upright the sponge and the eraser share its last row; on a screen on its side
   *  they are as long as the rest, each on a row of its own (the artist's catalogue): both forms are built, the
   *  stylesheet shows one. */
  private static readonly STUDIO_TOOLS: Tool[] = ['pen', 'brush', 'marker', 'pastel', 'paint', 'knife', 'airbrush', 'roller', 'charcoal', 'smudge', 'ruler', 'cutter', 'sponge', 'eraser'];
  private longBtns: Partial<Record<Tool, HTMLButtonElement>> = {};
  /** Each painted tool, measured the artist's way: by its two ends, its tip and its back, not by what rises from its middle
   * (the airbrush's cup and trigger are ornament). [length ÷ height, the ends' height ÷ length, the ends' middle ÷ height].
   * Every tool is shown as long as the others; its row is as tall as its ends, so the gaps between tools are even and
   * the ornaments reach into them. The stump, pointed at both ends, is measured by its body. */
  private static readonly GEOM: Record<string, [number, number, number]> = {
    // the artist's updated column (tools/icons/mktools8.py): the proportions of the new pictures; the ends as the artist
    // marked them (request 71); the new airbrush and the roller measured by their ends
    pen: [4.8, 0.1583, 0.507], brush: [5.902, 0.1361, 0.5], marker: [5.217, 0.1667, 0.5], pastel: [5.07, 0.1722, 0.5],
    paint: [4.444, 0.1139, 0.494], knife: [4.932, 0.1639, 0.513], airbrush: [2.707, 0.1194, 0.598], charcoal: [5.294, 0.1611, 0.5],
    smudge: [5.625, 0.15, 0.5], cutter: [3.789, 0.2167, 0.527], ruler: [4.615, 0.2111, 0.506],
    'sponge-long': [3.13, 0.2667, 0.496], 'eraser-long': [3.103, 0.2139, 0.522],
    roller: [3.956, 0.2306, 0.489],
  };
  /** The artist's column (tools/icons/mktools8.py), in the pixels of the artist's picture: every tool at one scale, the
   *  backs of all of them on one line, and the middles of the backs evenly spaced, S apart. For each tool: its width,
   *  its height, the middle of its back from its top, and the gap from its right side to the line of the backs. */
  private static readonly COL8 = { S: 149.6, span: 403 };
  private static readonly TOOL8: Record<string, [number, number, number, number]> = {
    pen: [385, 80, 41.0, 2], brush: [389, 66, 34.4, 1], marker: [386, 74, 37.5, 1], pastel: [386, 76, 37.0, 1], paint: [389, 87, 39.7, 2],
    knife: [392, 80, 36.7, 2], airbrush: [402, 148, 84.5, 1], roller: [397, 100, 45.7, 0], charcoal: [386, 73, 34.1, 1], smudge: [385, 68, 33.0, 1],
    ruler: [387, 84, 41.5, 1], cutter: [387, 102, 41.1, 4], sponge: [194, 123, 68.6, 193], eraser: [155, 117, 65.6, 1],
  };
  private static col8(b: HTMLElement, key: string) {
    const [w, h, back, rx] = UI.TOOL8[key];
    for (const [k, v] of [['--w', w], ['--h', h], ['--back', back], ['--rx', rx]] as [string, number][]) b.style.setProperty(k, String(v));
  }
  /** Room a tool needs above its row beyond the even gap, in its lengths: the airbrush's cup would touch the knife. */
  private static readonly PRE: Record<string, number> = { airbrush: 0.095 };
  private static geom(b: HTMLElement, key: string) {
    const [asp, ends, mid] = UI.GEOM[key];
    b.style.setProperty('--asp', String(asp)); b.style.setProperty('--ends', String(ends)); b.style.setProperty('--mid', String(mid));
    b.style.setProperty('--pre', String(UI.PRE[key] ?? 0));
  }
  /** Painted icons that take the colour in hand; the cutter, the ruler, the stump, the eraser and the charcoal (always black) keep their own. */
  private static toolPic(t: Tool) { return ['cutter', 'ruler', 'charcoal', 'smudge', 'eraser'].includes(t) ? I.pic(t).replace('class="pic"', `class="pic" data-plain="${t}"`) : I.tpic(t); }
  private buildDock() {
    const d = this.dock; d.id = 'dock';
    // read from the right: the easel (layers), the palette (colours), the tools cup
    // two pictures each: the easel's canvas is white while a tool is at work and shows the painting otherwise;
    // the palette wears the colour in hand, and its three colours only while the work rests
    this.layersBtn = btn(I.pic('easel') + I.pic('easel3').replace('class="pic"', 'class="pic alt"'));
    onTap(this.layersBtn, () => this.togglePanel(this.layers, () => this.refreshLayers()));
    this.drop = btn(I.tpic('palette') + I.pic('palette3').replace('class="pic"', 'class="pic alt"') + I.pic('palette-empty').replace('class="pic"', 'class="pic alt bare"')); this.drop.id = 'drop'; this.drop.classList.add('palette');
    onTap(this.drop, () => this.togglePanel(this.colors, () => this.drawWheel()));
    this.cup = btn(I.pic('cup-empty')); this.cup.id = 'cup';
    // one tap: the tools; two quick taps: put every tool down (the finger then moves the view and the layers)
    let last = 0;
    onTap(this.cup, () => {
      const now = performance.now();
      if (now - last < 380) { last = 0; this.app.putDown(); return; }
      last = now;
      const open = this.toolGrid.classList.contains('open');
      this.app.commitFloat();
      this.closePanels();
      if (!open) { this.placeToolPanel(); tintAll(this.toolGrid, this.app.color, true); this.toolGrid.classList.add('open'); this.fitToolGrid(); }
      this.cup.classList.toggle('on', !open);
    });
    d.append(this.cup, this.drop, this.layersBtn);
    d.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(d);
    this.hideable(d, 'down', 'dock');

    const g = this.toolGrid; g.id = 'toolgrid';
    const pair = el('div', 'pair');
    for (const t of UI.STUDIO_TOOLS) {
      const b = btn(UI.toolPic(t));
      b.classList.add('t-' + t);
      if (UI.TOOL8[t]) UI.col8(b, t); else if (UI.GEOM[t]) UI.geom(b, t);
      onTap(b, () => this.chooseTool(t));
      this.toolBtns[t] = b;
      (t === 'sponge' || t === 'eraser' ? pair : g).append(b);
    }
    g.append(pair);
    // on a screen on its side: the long sponge between the charcoal and the stump, the long eraser last
    for (const t of ['eraser', 'sponge'] as Tool[]) {
      const b = btn(t === 'sponge' ? I.tpic('sponge-long') : I.pic('eraser-long').replace('class="pic"', 'class="pic" data-plain="eraser-long"'), 'long t-' + t);
      UI.geom(b, t + '-long');
      onTap(b, () => this.chooseTool(t));
      this.longBtns[t] = b;
      if (t === 'sponge') this.toolBtns.charcoal.after(b); else g.append(b);
    }
    addEventListener('resize', () => { this.placeToolPanel(); this.fitToolGrid(); });
    loadStamps();
    g.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(g);

    // Studio: three to a row in fine-ruled cells, like the sponge's stamps, the lines first
    if (STUDIO) {
      this.shapeGrid.classList.add('stampgrid');
      this.shapeGrid.addEventListener('pointerdown', (e) => e.stopPropagation());
      for (const k of SHAPES) {
        const cell = el('div', 'stamp'), b = btn(I.tpic('sh-' + k));
        cell.append(b);
        onTap(cell, () => { this.app.armShape(k as ShapeKind); this.closePanels(); });
        this.shapeBtns.set(k, b); this.shapeGrid.append(cell);
      }
    } else {
      // lines on top (straight, zigzag, wave), the solid shapes under them
      const lines = el('div', 'shaperow'), solids = el('div', 'shaperow');
      for (const k of BASIC_SHAPES) {
        const b = btn(I.tpic('sh-' + k));
        onTap(b, () => { this.app.armShape(k as ShapeKind); this.closePanels(); });
        this.shapeBtns.set(k, b); (isLine(k as ShapeKind) ? lines : solids).append(b);
      }
      this.shapeGrid.append(lines, solids);
    }
  }
  private dockKey = '';
  /** The easel shows its painting while the layers are open, a layer is lifted, or no tool is in hand; the palette its three colours only at rest. */
  refreshDock() {
    if (!STUDIO || !this.layersBtn) return;
    // orders v8, ch. 6: the easel shows a painting once the layers hold any work, a bare canvas while they are empty;
    // the palette lies bare until a colour is chosen, wears the colour chosen, and its three colours while every tool
    // is put down
    const app = this.app, bare = app.freshColour, rest = !bare && app.idle && !app.freshTool && !app.float;
    const lit = !app.doc.layers.every((l) => app.isBlankLayer(l));
    const key = +rest + ',' + +lit + ',' + +bare;
    if (key === this.dockKey) return;
    this.dockKey = key;
    this.layersBtn.classList.toggle('lit', lit);
    this.drop.classList.toggle('rest', rest);
    this.drop.classList.toggle('bare', bare);
  }
  /** The cup at once (the broom): no waiting for the colour to settle. */
  refreshCupNow() { this.cupKey = '-'; this.refreshCup(); this.refreshDock(); }
  private cupKey = '';
  /** With no tool in hand the cup holds all of them; otherwise it is empty but for the tool in hand, in its colour. */
  private refreshCup() {
    const app = this.app, im = this.cup?.querySelector('img');
    if (!im) return;
    // the cup stands empty until a tool is taken (and again after the broom), holds every tool while they are all
    // put down, and otherwise only the tool in hand, in its colour
    const key = app.freshTool ? 'empty' : app.idle ? '' : app.tool + hex(app.color);
    if (key === this.cupKey) return;
    this.cupKey = key;
    if (key === 'empty') { im.src = 'ui/cup-empty.webp'; return; }
    if (!key) { im.src = 'ui/cup.webp'; return; }
    cupWithTool(app.tool, app.color).then((u) => { if (this.cupKey === key) im.src = u; }, () => { this.cupKey = ''; setTimeout(() => this.refreshCup(), 1500); });
  }
  /** The column scrolls only when its tools do not all fit; otherwise nothing clips the glow of the tool in hand. */
  private fitToolGrid() {
    const g = this.toolGrid;
    if (!g.classList.contains('open')) return;
    g.classList.remove('fits');
    g.classList.toggle('fits', g.scrollHeight <= g.clientHeight + 1);
  }
  /** The tools column stands over the cup; the list of the tool chosen opens to its right, over the palette and the easel. */
  private placeToolPanel() {
    if (!this.cup) return;
    const st = this.root.style;
    const wide = innerWidth > innerHeight;
    this.root.classList.toggle('wide', wide);
    // the law (docs/orders.md ch. 1), in hundredths of the screen's short side (vm), measured from the right edge:
    // columns 1 and 2 (layers, brushes) from 1.5 to 36; column 3 (tools, inserts) from 38 to 52.5; every list's foot
    // on the tabs under it, and its top no higher than the middle of the screen upright, 3% from the top on its side
    const W = z(innerWidth), H = z(innerHeight), vm = Math.min(W, H) / 100;
    // measured from the pictures themselves (the cup's tools rise above its button): the lists stand on what is seen
    // as they stand at rest: the lift and swell of the tab in hand are left out, or the lists would move when it is tapped
    const pic = (b: HTMLElement) => {
      const e = (b.querySelector('.pic') ?? b) as HTMLElement, br = b.getBoundingClientRect();
      if (e === b) return { top: z(br.top) };
      const dy = e.offsetParent === b ? e.offsetTop : e.offsetTop - b.offsetTop;
      return { top: z(br.top) + dy };
    };
    const easel = pic(this.layersBtn), cup = pic(this.cup);
    const b3 = H - cup.top, b12 = H - easel.top, lim = H * (wide ? 0.03 : 0.51);
    const colw = 14.5 * vm, x = W - 38 * vm - colw;
    // every list (tools, brushes, layers, inserts, the wheel) ends on one line: the foot of the tools column, a small
    // clear gap (4 vm) above the tallest of the tabs (the artist's note)
    const lb = Math.max(b3, b12) + 4 * vm;
    // the tools at full measure (17.8 vm long, rungs 138 apart) need this much height; where the slot is shorter (an
    // upright tablet) the column rises above the middle, and its top is the top limit of every list (the artist's word)
    const SMIN = 138, need = (12 * SMIN + UI.TOOL8.pen[2] + UI.TOOL8.sponge[1] - UI.TOOL8.sponge[2]) * (17.8 * vm) / UI.COL8.span;
    const listh = Math.max(60, H - lb - lim, Math.min(need, H - lb - H * 0.03)), listh12 = listh;
    const rowh = Math.max(14, Math.min(44, Math.floor(listh / (wide ? 15 : 12))));
    for (const [k, v] of [['--vm', vm], ['--colx', x], ['--colw', colw], ['--rowh', rowh], ['--b3', b3], ['--b12', b12], ['--lb', lb], ['--lim', lim], ['--listh', listh], ['--listh12', listh12]] as [string, number][])
      st.setProperty(k, v.toFixed(2) + 'px');
    // the artist's column: thirteen rows S apart (the middles of the tools' backs), every tool at one scale u, as large
    // as the column's width allows and small enough for all thirteen rows to fit
    // the ladder (the artist's law): the column fills its whole slot, from the top limit to the common foot; the pen's
    // top on the slot's top, the sponge's foot on its foot, and the thirteen middles of the backs on thirteen rungs
    // evenly spaced between them. The tools are as large as the column's width allows, smaller only if rows would touch
    // the artist's measure (his picture of the column on the screen): every tool 17.8% of the screen's short side long,
    // its tip on the left edge of column 3, reaching right past it; smaller only where the slot is too short for the
    // thirteen rungs (an upright tablet). The rungs never closer than 138 of the artist's pixels: the airbrush's cup
    // and the cutter's body then still clear the tools above them
    const rows = 13, S = UI.COL8.S, span = UI.COL8.span;
    const above = UI.TOOL8.pen[2], below = UI.TOOL8.sponge[1] - UI.TOOL8.sponge[2];
    const u = Math.max(0.05, Math.min((17.8 * vm) / span, listh / ((rows - 1) * SMIN + above + below)));
    const step = (listh - (above + below) * u) / (rows - 1), tw = Math.max(colw, span * u);
    st.setProperty('--u', u.toFixed(4) + 'px'); st.setProperty('--S', String(S)); st.setProperty('--span', String(span));
    st.setProperty('--tw', tw.toFixed(2) + 'px');
    st.setProperty('--row', step.toFixed(2) + 'px');
    st.setProperty('--mt', (above * u - step / 2).toFixed(2) + 'px'); st.setProperty('--mb', (below * u - step / 2).toFixed(2) + 'px');
    // every tool's list starts level with the top of the column: the top of the first tool, the pen, as it is seen
    if (this.toolGrid.classList.contains('open')) {
      const pen = this.toolBtns.pen?.querySelector('.pic')?.getBoundingClientRect();
      st.setProperty('--listtop', z(pen ? pen.top : this.toolGrid.getBoundingClientRect().top) + 'px');
    }
  }
  /** A tool from the cup: it is taken at once, and its own list follows to the right of the column (the cutter needs none). */
  private chooseTool(t: Tool) {
    this.app.setTool(t);
    if (t === 'cutter') { this.closePanels(); return; }
    this.placeToolPanel();
    this.brushes.classList.add('open');
    this.fillOptions();
  }

  private rulerBtn: HTMLButtonElement | null = null;
  private rulerMenu = el('div');
  private shapeBtns = new Map<string, HTMLButtonElement>();
  /** The ruler opens a column of shapes under it; a shape chosen there is drawn by dragging on the paper. */
  private toggleRuler() {
    const m = this.rulerMenu;
    if (m.classList.contains('open')) { this.closeRuler(); return; }
    this.closePanels();
    if (!m.childElementCount) {
      m.id = 'rulermenu';
      m.addEventListener('pointerdown', (e) => e.stopPropagation());
      for (const k of BASIC_SHAPES) {
        const b = btn(I.pic('sh-' + k));
        onTap(b, () => { this.app.armShape(this.app.shape === k ? null : k); });
        this.shapeBtns.set(k, b);
        m.append(b);
      }
      this.root.append(m);
    }
    const r = this.rulerBtn!.getBoundingClientRect();
    m.style.left = z(r.left) + 'px'; m.style.top = z(r.bottom) + 2 + 'px';
    m.style.setProperty('--btn', z(r.width) + 'px');
    m.classList.add('open');
    this.app.armShape(this.app.shape ?? 'line');
  }
  closeRuler() {
    if (!this.rulerMenu.classList.contains('open')) return;
    this.rulerMenu.classList.remove('open');
    if (this.app.shape) this.app.armShape(null); else this.refreshTools();
  }

  /** A bar or knob can be pushed off the screen; a small arrow left at the edge brings it back. */
  private hideable(bar: HTMLElement, dir: 'up' | 'right' | 'left' | 'down', cls = '', onAway?: () => void) {
    const back: Record<string, 'down' | 'left' | 'right' | 'up'> = { up: 'down', right: 'left', left: 'right', down: 'up' };
    const tab = btn(I.iconChevron(back[dir]), 'edgetab ' + dir + (cls ? ' ' + cls : ''));
    this.root.append(tab);
    const set = (away: boolean) => {
      bar.classList.toggle('away', away); tab.classList.toggle('show', away);
      if (away) { this.closePanels(); onAway?.(); }
    };
    const T = 28;
    const away = (dx: number, dy: number) =>
      dir === 'up' ? dy < -T && Math.abs(dy) > Math.abs(dx) : dir === 'down' ? dy > T && Math.abs(dy) > Math.abs(dx)
        : dir === 'right' ? dx > T && Math.abs(dx) > Math.abs(dy) : dx < -T && Math.abs(dx) > Math.abs(dy);
    const ret = (dx: number, dy: number) => (dir === 'up' ? dy > 14 : dir === 'down' ? dy < -14 : dir === 'right' ? dx < -14 : dx > 14);
    const track = (target: HTMLElement, test: (dx: number, dy: number) => boolean, act: () => void, tapToo: boolean) => {
      target.addEventListener('pointerdown', (e) => {
        const x0 = e.clientX, y0 = e.clientY, t0 = e.timeStamp;
        let done = false;
        const mv = (ev: PointerEvent) => {
          if (done || ev.pointerId !== e.pointerId) return;
          if (test(ev.clientX - x0, ev.clientY - y0)) { done = true; act(); }
        };
        const up = (ev: PointerEvent) => {
          if (ev.pointerId !== e.pointerId) return;
          removeEventListener('pointermove', mv, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
          if (!done && tapToo && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 12 && ev.timeStamp - t0 < 600) act();
        };
        addEventListener('pointermove', mv, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
      }, true);
    };
    track(bar, away, () => set(true), false);
    track(tab, ret, () => set(false), true);
    tab.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  // offer installation from inside the page, since few people look in the browser menu
  private buildInstall() {
    const b = btn(I.iconInstall()); b.id = 'install';
    let deferred: any = null;
    const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || (navigator as any).standalone;
    if (standalone) return;
    // the button is always there in the browser: the browser offers its own install only now and then
    // (not again soon after the app was removed, and never in some browsers), so without it a tap explains the menu way
    b.classList.add('show');
    addEventListener('beforeinstallprompt', (e: Event) => { e.preventDefault(); deferred = e; });
    addEventListener('appinstalled', () => { deferred = null; b.classList.remove('show'); });
    onTap(b, async () => {
      if (deferred) {
        deferred.prompt();
        try { const c = await deferred.userChoice; if (c?.outcome === 'accepted') b.classList.remove('show'); } catch { /* ignored */ }
        deferred = null;
        return;
      }
      // no prompt from the browser yet: the button only nods (no words anywhere in the app)
      b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash');
    });
    this.root.append(b);
  }
  refreshTools() {
    const app = this.app, inHand = !app.idle && !app.shape;
    for (const t of Object.keys(this.toolBtns) as Tool[]) this.toolBtns[t].classList.toggle('on', inHand && t === app.tool);
    this.rulerBtn?.classList.toggle('on', !!app.shape);
    for (const [k, b] of this.shapeBtns) b.classList.toggle('on', k === app.shape);
    if (!app.shape && this.rulerMenu.classList.contains('open')) this.rulerMenu.classList.remove('open');
    if (STUDIO) {
      this.refreshCup(); this.refreshDock();
      for (const t of UI.STUDIO_TOOLS) this.toolBtns[t].classList.toggle('on', !app.idle && t === app.tool);
      for (const [t, b] of Object.entries(this.longBtns)) b!.classList.toggle('on', !app.idle && t === app.tool);
    }
    this.refreshPads();
    if (this.brushes.classList.contains('open')) this.fillOptions();
  }
  flashPlus() { this.plusBtn.classList.remove('flash'); void this.plusBtn.offsetWidth; this.plusBtn.classList.add('flash'); }

  private togglePanel(p: HTMLElement, onOpen?: () => void) {
    // a selected layer stays selected while the layers or the colours are open (to recolour a text, to reach its T)
    if (!(STUDIO && (p === this.layers || p === this.colors))) this.app.commitFloat();
    const open = !p.classList.contains('open');
    this.closePanels();
    if (open) { if (STUDIO) this.placeToolPanel(); p.classList.add('open'); onOpen?.(); }
    this.layersBtn.classList.toggle('on', this.layers.classList.contains('open'));
    if (STUDIO) this.drop.classList.toggle('on', this.colors.classList.contains('open'));
    this.refreshDock();
  }
  toggleBrushes() { this.togglePanel(this.brushes, () => this.fillOptions()); }
  closePanels(soft = false) {
    for (const p of soft ? [this.brushes, this.colors, this.exp, this.addMenu, this.toolGrid] : [this.brushes, this.colors, this.layers, this.exp, this.addMenu, this.toolGrid]) p.classList.remove('open');
    this.toolGrid.classList.remove('aside'); this.brushes.classList.remove('wide');
    this.cup?.classList.remove('on');
    this.drop?.classList.toggle('on', false);
    this.scrim.classList.remove('open');
    this.layersBtn?.classList.toggle('on', this.layers.classList.contains('open'));
    if (!soft) this.menuFor = null;
    this.refreshDock();
  }

  // ---------------------------------------------------------------- feedback
  /** A short written message in the middle of the screen. */
  /** Something could not be done (a file that will not open): a sad face, no words. The reason goes to the console. */
  note(why = '') {
    if (why) console.warn(why);
    const n = el('div', 'sadface'); n.textContent = '😔';
    onTap(n, () => n.remove());
    this.root.append(n); setTimeout(() => n.remove(), 2200);
  }
  /** The guide video (published with the app) over the whole screen. A tap outside the picture closes it; a video that will not play is a 😔. */
  /** The guide (a long press on the red hand): a video over the paper like any video in the app — one finger moves it,
   *  two fingers size it, a tap on the picture stops and plays it, the time line chooses the moment. It is no layer and never saved;
   *  it goes when it ends, or at another long press on the red hand. */
  private guide: (() => void) | null = null;
  showGuide() {
    if (this.guide) { this.guide(); return; }
    const box = el('div', 'guidebox'), v = document.createElement('video'), ctl = el('div', 'gctl');
    // no button on the picture: only the time line at its foot, while a finger is on it and fading for 3 seconds after
    const line = el('div', 'gline', '<i></i><b></b>');
    ctl.append(line);
    v.src = import.meta.env.BASE_URL + 'help/guide.mp4';
    v.muted = true; v.playsInline = true; v.autoplay = true; v.preload = 'auto';
    v.disablePictureInPicture = true;
    box.append(v, ctl);
    // first place: a narrow phone picture at the top left, clear of the layers and the dock
    const ar = 9 / 16;
    let w = Math.round(Math.min(z(innerWidth) * 0.56, z(innerHeight) * 0.5 * ar)), x = 10, y = 64;
    const place = () => {
      const VW = z(innerWidth), VH = z(innerHeight);
      w = Math.max(110, Math.min(VW * 1.4, w));
      const h = w / ar;
      x = Math.max(60 - w, Math.min(VW - 60, x)); y = Math.max(-h + 60, Math.min(VH - 60, y));
      box.style.width = w + 'px'; box.style.height = h + 'px'; box.style.setProperty('--bs', Math.max(18, Math.min(44, w * 0.11)) + 'px');
      box.style.transform = `translate(${x}px, ${y}px)`;
    };
    place();
    // the time line shows at a touch and fades away over 3 seconds once the fingers leave, as on any video in the app
    let fade = 0;
    const wake = () => { box.classList.add('awake'); clearTimeout(fade); };
    const sleep = () => { clearTimeout(fade); fade = window.setTimeout(() => box.classList.remove('awake'), 60); };
    const tick = () => {
      const t = (v.currentTime || 0) / (v.duration || 1);
      (line.firstElementChild!.nextElementSibling as HTMLElement).style.width = t * 100 + '%';
      box.classList.toggle('playing', !v.paused);
    };
    v.addEventListener('timeupdate', tick); v.addEventListener('play', tick); v.addEventListener('pause', tick);
    const close = () => {
      if (!this.guide) return;
      this.guide = null; clearTimeout(fade);
      v.pause(); v.removeAttribute('src'); v.load(); box.remove();
    };
    this.guide = close;
    v.addEventListener('ended', close);
    v.addEventListener('error', () => { close(); this.note('guide video failed'); }, { once: true });
    // fingers: one moves it (or chooses the moment on the time line, or taps it to stop and play); two size it
    const pts = new Map<number, { x: number; y: number }>();
    let mode: 'move' | 'scrub' | 'play' | null = null, d0 = 0, w0 = 0, mx = 0, my = 0, moved = false;
    const seek = (cx: number) => {
      const r = line.getBoundingClientRect();
      if (v.duration) v.currentTime = Math.max(0, Math.min(1, (cx - r.left) / r.width)) * v.duration;
      tick();
    };
    const mid = () => { const a = [...pts.values()]; return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) }; };
    box.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); e.preventDefault();
      box.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: z(e.clientX), y: z(e.clientY) });
      // the line answers only while it can be seen
      const seen = parseFloat(getComputedStyle(ctl).opacity) > 0.15;
      wake();
      if (pts.size === 1) {
        moved = false; mx = z(e.clientX); my = z(e.clientY);
        const lr = line.getBoundingClientRect(), pad = 14;
        const onLine = seen && e.clientX >= lr.left - pad && e.clientX <= lr.right + pad && e.clientY >= lr.top - pad * 1.5 && e.clientY <= lr.bottom + pad * 1.5;
        if (onLine) { mode = 'scrub'; seek(e.clientX); }
        else mode = 'play';
      } else if (pts.size === 2) { const m = mid(); d0 = m.d || 1; w0 = w; mx = m.x; my = m.y; mode = null; }
    });
    box.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      p.x = z(e.clientX); p.y = z(e.clientY);
      if (pts.size >= 2) {
        const m = mid(), k = m.d / d0, nw = w0 * k;
        // sized about the fingers' middle, and carried with it
        x = m.x - ((m.x - x) * nw) / w + (m.x - mx); y = m.y - ((m.y - y) * nw) / w + (m.y - my);
        w = nw; mx = m.x; my = m.y; place(); wake(); return;
      }
      if (mode === 'scrub') { seek(e.clientX); wake(); return; }
      const dx = z(e.clientX) - mx, dy = z(e.clientY) - my;
      if (!moved && Math.hypot(dx, dy) * K < 8) return;
      moved = true; if (mode === 'play') mode = 'move';
      if (mode === 'move') { x += dx; y += dy; mx = z(e.clientX); my = z(e.clientY); place(); }
    });
    const up = (e: PointerEvent) => {
      e.stopPropagation();
      if (!pts.delete(e.pointerId)) return;
      if (pts.size === 0) {
        if (mode === 'play' && !moved) { if (v.paused) v.play().catch(() => {}); else v.pause(); }
        mode = null; sleep();
      } else if (pts.size === 1) { const a = [...pts.values()][0]; mx = a.x; my = a.y; mode = 'move'; moved = true; }
    };
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    box.addEventListener('contextmenu', (e) => e.preventDefault());
    this.root.append(box);
    v.play().catch(() => {});
  }
  toast(kind: 'undo' | 'redo' | 'lock' | 'eye' | 's-save') {
    const t = this.toastEl;
    t.innerHTML = kind === 's-save' ? I.pic('s-save') : kind === 'undo' ? I.iconArrow(false) : kind === 'redo' ? I.iconArrow(true) : kind === 'lock' ? I.iconLock(true) : I.iconEye(false);
    t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  }
  loupe(o: { x: number; y: number; now: RGB; old: RGB } | null) {
    const l = this.loupeEl;
    if (!o) { l.classList.remove('show'); return; }
    l.classList.add('show');
    l.style.left = z(o.x) + 'px'; l.style.top = Math.max(50, z(o.y)) + 'px';
    (l.children[0] as HTMLElement).style.background = rgbStr(o.now);
    (l.children[1] as HTMLElement).style.background = rgbStr(o.old);
  }
  dimLabel(o: { x: number; y: number; text: string } | null) {
    if (!o) { this.dim.classList.remove('show'); return; }
    this.dim.textContent = o.text;
    this.dim.style.left = clamp(z(o.x), 4, z(innerWidth) - 70) + 'px';
    this.dim.style.top = clamp(z(o.y), 4, z(innerHeight) - 50) + 'px';
    this.dim.classList.add('show');
  }

  // ---------------------------------------------------------------- size / opacity knobs (L shape, no visible track)
  // Vertical: a small grey ball rising from the bottom-left corner → bigger brush.
  // Horizontal: a small grey square sliding right from the corner → more transparent.
  private guideH = el('div', 'guide h');
  private guideV = el('div', 'guide v');
  private idleTimer = 0;
  /** Knobs fade almost to nothing when left alone and come back when touched. */
  wakeKnobs() {
    this.padV.classList.remove('idle'); this.padH.classList.remove('idle');
    clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => { this.padV.classList.add('idle'); this.padH.classList.add('idle'); }, 2600);
  }
  private buildPads() {
    this.padV = el('div', 'knob2 ball', '<img alt="" draggable="false">') as HTMLDivElement;
    this.padH = el('div', 'knob2 cube', '<img alt="" draggable="false">') as HTMLDivElement;
    this.root.append(this.guideH, this.guideV, this.padV, this.padH);
    const SMAX = 600;
    const toV = (s: number) => Math.log(s) / Math.log(SMAX), fromV = (v: number) => Math.exp(clamp(v) * Math.log(SMAX));
    // how far a finger moves (on the screen) for the whole range: the knobs are drawn K times larger on a tablet
    const len = () => Math.max(64, Math.min(86, z(innerHeight) * 0.1)) * K;
    const drag = (k: HTMLElement, isSize: boolean, f: (d: number) => void) => {
      let last = 0, on = false, start = 0;
      k.addEventListener('pointerdown', (e) => {
        e.stopPropagation(); on = true; last = isSize ? e.clientY : e.clientX;
        start = isSize ? this.app.set.size : this.app.set.opacity;
        this.wakeKnobs(); clearTimeout(this.idleTimer);
        k.setPointerCapture(e.pointerId); k.classList.add('on');
        (isSize ? this.guideV : this.guideH).classList.add('show');
        this.app.commitFloat(); this.closePanels(true); this.showPreview(isSize);
      });
      k.addEventListener('pointermove', (e) => {
        if (!on) return;
        const c = isSize ? e.clientY : e.clientX;
        f((c - last) / len()); last = c;
        this.refreshPads(); this.showPreview(isSize);
      });
      const end = () => {
        if (!on) return; on = false; k.classList.remove('on');
        // pushed away rather than turned: keep the value it had
        if (k.classList.contains('away')) { if (isSize) this.app.set.size = start; else this.app.set.opacity = start; this.refreshPads(); }
        this.guideV.classList.remove('show'); this.guideH.classList.remove('show');
        this.preview.classList.remove('show'); this.num.classList.remove('show');
        this.app.savePrefs(); this.rememberBrushSettings();
        this.wakeKnobs();
      };
      k.addEventListener('pointerup', end); k.addEventListener('pointercancel', end);
    };
    // up → bigger (screen y decreases)
    drag(this.padV, true, (d) => { const s = this.app.set; s.size = clamp(Math.round(fromV(toV(s.size) - d) * 10) / 10, 1, SMAX); });
    // right → more transparent
    drag(this.padH, false, (d) => { const s = this.app.set; s.opacity = clamp(s.opacity - d * 0.99, 0.01, 1); });
    (this as any).toV = toV; (this as any).len = len;
    addEventListener('resize', () => this.refreshPads());
    this.wakeKnobs();
    // each knob can be pushed off at the corner: the ball to the left, the cube down
    this.hideable(this.padV, 'left', 'kb');
    this.hideable(this.padH, 'down', 'kc');
  }
  refreshPads() {
    const s = this.app.set, toV = (this as any).toV as (n: number) => number, L = (this as any).len() as number;
    const st = this.root.style;
    st.setProperty('--L', L + 'px');
    st.setProperty('--tv', String(clamp(toV(s.size))));
    st.setProperty('--th', String(clamp((1 - s.opacity) / 0.99)));
    // the knobs wear the current colour
    const c = this.app.color, lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
    st.setProperty('--kc', rgbStr(c));
    st.setProperty('--kh', rgbStr(shade(c, 0.3)));
    st.setProperty('--kl', rgbStr(shade(c, -0.18)));
    st.setProperty('--ko', lum > 200 ? 'rgba(0,0,0,.35)' : lum < 50 ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.25)');
    this.paintKnobs(c);
  }
  private knobKey = '';
  /** The knobs are pictures in the colour in hand: a browser's dark mode darkens CSS colours, never pictures. */
  private paintKnobs(c: RGB) {
    const d = Math.max(3, Math.ceil(udpr(3))), key = hex(c) + d;
    if (key === this.knobKey) return;
    this.knobKey = key;
    const S = 34 * d, lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
    const edge = lum > 200 ? 'rgba(0,0,0,.35)' : lum < 50 ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.3)';
    const draw = (ball: boolean) => {
      const cv = makeCanvas(S, S), g = ctx2d(cv), r = (ball ? 11 : 9.5) * d, m = S / 2;
      g.save();
      g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 4 * d; g.shadowOffsetY = 2.5 * d;
      g.beginPath();
      if (ball) g.arc(m, m, r, 0, Math.PI * 2); else g.roundRect(m - r, m - r, 2 * r, 2 * r, 4.5 * d);
      let gr: CanvasGradient;
      if (ball) {
        gr = g.createRadialGradient(m - r * 0.32, m - r * 0.44, 0, m, m, r);
        gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.16, rgbStr(shade(c, 0.3)));
        gr.addColorStop(0.42, rgbStr(c)); gr.addColorStop(0.82, rgbStr(c)); gr.addColorStop(1, rgbStr(shade(c, -0.18)));
      } else {
        gr = g.createLinearGradient(m - r, m - r, m + r, m + r);
        gr.addColorStop(0, rgbStr(shade(c, 0.3))); gr.addColorStop(0.3, rgbStr(c)); gr.addColorStop(0.8, rgbStr(c)); gr.addColorStop(1, rgbStr(shade(c, -0.18)));
      }
      g.fillStyle = gr; g.fill();
      g.restore();
      g.lineWidth = d; g.strokeStyle = edge; g.stroke();
      return cv.toDataURL('image/png');
    };
    (this.padV.firstChild as HTMLImageElement).src = draw(true);
    (this.padH.firstChild as HTMLImageElement).src = draw(false);
  }
  private showPreview(size: boolean) {
    const s = this.app.set, app = this.app;
    const d = Math.max(4, s.size * app.view.s);
    const p = this.preview;
    p.style.width = p.style.height = z(d) + 'px';
    p.style.left = z(innerWidth / 2) + 'px'; p.style.top = z(innerHeight / 2) + 'px';
    const col = app.tool === 'eraser' ? 'rgba(255,255,255,0)' : rgbStr(app.color, s.opacity);
    p.style.background = col;
    p.classList.add('show');
    const n = this.num;
    n.textContent = size ? String(Math.round(s.size)) : String(Math.round(s.opacity * 100));
    const r = (size ? this.padV : this.padH).getBoundingClientRect();
    if (size) { n.style.left = z(r.right) + 10 + 'px'; n.style.top = z(r.top + r.height / 2) - 13 + 'px'; }
    else { n.style.left = z(r.left + r.width / 2) - 18 + 'px'; n.style.top = z(r.top) - 36 + 'px'; }
    n.classList.add('show');
  }

  // ---------------------------------------------------------------- brush library
  private blist = el('div', 'blist');
  private previews = new Map<number, HTMLCanvasElement>();
  private knob = el('div', 'knob');
  private bbody = el('div', 'bbody');
  private klist = el('div', 'blist klist');
  private penBox = el('div', 'penopts');
  private stampGrid = el('div', 'stampgrid');
  /** The roller's units (orders v8, ch. 4): floral, rosettes, tiles, three to a row like the stamps. */
  private unitGrid = el('div', 'stampgrid unitgrid');
  private stabEl!: HTMLElement;
  private buildBrushes() {
    const b = this.brushes; b.id = 'brushes';
    // rough ↔ smooth, for the tool in hand; the middle is the hand as it is
    const stab = el('div', 'stab');
    const track = el('div', 'track', '<div class="rail"></div><div class="mid"></div>');
    track.append(this.knob);
    stab.append(el('span', '', I.iconShaky()), track, el('span', '', I.iconSteady()));
    const setStab = (e: PointerEvent) => {
      const r = track.getBoundingClientRect();
      let v = clamp((e.clientX - r.left) / r.width);
      if (Math.abs(v - 0.5) < 0.025) v = 0.5;
      this.app.set.smooth = v;
      this.knob.style.left = v * 100 + '%';
    };
    track.addEventListener('pointerdown', (e) => { e.stopPropagation(); track.setPointerCapture(e.pointerId); setStab(e); });
    track.addEventListener('pointermove', (e) => { if (track.hasPointerCapture(e.pointerId)) setStab(e); });
    track.addEventListener('pointerup', () => this.app.savePrefs());

    if (STUDIO) {
      // one list for the tool in hand: no side column of families
      this.bbody.append(this.blist);
    } else {
      // Sketch keeps its column of brush families
      const groups = el('div', 'groups');
      for (let g = 0; g < GROUP_COUNT; g++) {
        const gb = btn(I.iconGroup(g));
        onTap(gb, () => this.showList(g));
        this.groupBtns.push(gb); groups.append(gb);
      }
      this.bbody.append(groups, this.blist);
    }
    this.stabEl = stab;
    b.append(stab, this.penBox, this.bbody, this.klist, this.shapeGrid, this.stampGrid, this.unitGrid);
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(b);
  }
  /** Fill the options panel for the tool in hand: each tool shows only its own marks, in one list. */
  private fillOptions() {
    const t = this.app.tool;
    this.knob.style.left = this.app.set.smooth * 100 + '%';
    this.brushes.dataset.tool = t;
    const stamps = STUDIO && t === 'sponge';
    const lists = STUDIO ? !stamps && toolBrushes(t).length > 0 : t === 'brush' || t === 'smudge' || t === 'eraser';
    this.bbody.style.display = lists ? '' : 'none';
    this.stampGrid.style.display = stamps ? '' : 'none';
    this.unitGrid.style.display = t === 'roller' ? '' : 'none';
    if (t === 'roller') this.showUnits();
    // the stamps stand beside the column like every other list, three to a row
    if (stamps) this.showStamps();
    this.klist.style.display = t === 'knife' ? '' : 'none';
    this.penBox.style.display = t === 'pen' ? '' : 'none';
    this.shapeGrid.style.display = t === 'ruler' ? '' : 'none';
    this.stabEl.style.display = ''; // the ruler too: sharp corners ↔ evenly rounded ones
    if (lists) this.showList(STUDIO ? -1 : BRUSHES[this.app.set.brush]?.group ?? 0);
    if (t === 'knife') this.showKnives();
    if (t === 'pen') this.showPen();
    if (t === 'ruler') for (const [k, b] of this.shapeBtns) { b.classList.toggle('on', k === this.app.shape); b.parentElement?.classList.toggle('sel', STUDIO && k === this.app.shape); }
    tintAll(this.brushes, this.app.color, true);
  }
  /** The sponge's stamps, each drawn in the colour in hand (a picture, which no dark mode recolours). */
  private stampInk = '';
  private stampRedraw = 0;
  private showStamps() {
    const g = this.stampGrid, sel = this.app.set.brush, ink = rgbStr(this.app.color);
    if (!g.childElementCount) {
      for (const b of toolBrushes('sponge')) {
        const cell = el('div', 'stamp'), cv = makeCanvas(96, 96);
        // the textures, grasses, leaves, birds and stars that joined the stamps (orders v8) are drawn, not pictures
        if (b.tip.shape !== 'img') { (cv as any).brush = b; cell.append(cv); cell.dataset.id = String(b.id); onTap(cell, () => this.pickBrush(b.id)); g.append(cell); continue; }
        const im = new Image(); im.src = `stamps/${b.tip.name}.png`;
        (cv as any).pic = im;
        im.onload = () => { this.stampInk = ''; if (!this.stampRedraw) this.stampRedraw = requestAnimationFrame(() => { this.stampRedraw = 0; this.showStamps(); }); };
        cell.append(cv); cell.dataset.id = String(b.id);
        onTap(cell, () => this.pickBrush(b.id));
        g.append(cell);
      }
    }
    if (ink !== this.stampInk) {
      this.stampInk = ink;
      for (const cv of g.querySelectorAll('canvas')) {
        const im = (cv as any).pic as HTMLImageElement, c2 = ctx2d(cv);
        c2.globalCompositeOperation = 'source-over'; c2.clearRect(0, 0, 96, 96);
        if ((cv as any).brush) {
          // one stamp of it, whole and centred, in the colour in hand, like the pictures beside it
          const tip = getTip((cv as any).brush.tip, 84);
          c2.drawImage(tip, 6, 6, 84, 84);
          c2.globalCompositeOperation = 'source-in'; c2.fillStyle = ink; c2.fillRect(0, 0, 96, 96);
          continue;
        }
        if (!im.complete || !im.naturalWidth) continue;
        c2.drawImage(im, 0, 0, 96, 96);
        c2.globalCompositeOperation = 'source-in'; c2.fillStyle = ink; c2.fillRect(0, 0, 96, 96);
      }
    }
    for (const c of g.children) (c as HTMLElement).classList.toggle('sel', +(c as HTMLElement).dataset.id! === sel);
  }
  private unitInk = '';
  private showUnits() {
    const g = this.unitGrid, sel = this.app.set.brush, ink = rgbStr(this.app.color);
    if (!g.childElementCount) {
      loadUnits();
      UNIT_PARTS.forEach(([a, z], part) => {
        // a fine line between the floral units, the rosettes and the tiles (no words)
        if (part) g.append(el('div', 'upart'));
        for (let i = a; i < z; i++) {
          const cell = el('div', 'stamp'), cv = makeCanvas(96, 96);
          cell.append(cv); cell.dataset.id = String(i);
          onTap(cell, () => this.pickBrush(i));
          g.append(cell);
        }
      });
    }
    if (ink !== this.unitInk) {
      let missing = false;
      for (const cell of g.querySelectorAll<HTMLElement>('.stamp')) {
        const cv = cell.firstChild as HTMLCanvasElement, c2 = ctx2d(cv), im = unitImg(UNITS[+cell.dataset.id!]);
        c2.globalCompositeOperation = 'source-over'; c2.clearRect(0, 0, 96, 96);
        if (!im) { missing = true; continue; }
        const k = 84 / Math.max(im.naturalWidth, im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
        c2.drawImage(im, (96 - w) / 2, (96 - h) / 2, w, h);
        c2.globalCompositeOperation = 'source-in'; c2.fillStyle = ink; c2.fillRect(0, 0, 96, 96);
      }
      // the pictures still on their way: try again shortly
      if (missing) setTimeout(() => { if (this.unitGrid.style.display !== 'none') { this.unitInk = ''; this.showUnits(); } }, 300);
      else this.unitInk = ink;
    }
    for (const c of g.querySelectorAll<HTMLElement>('.stamp')) c.classList.toggle('sel', +c.dataset.id! === sel);
  }
  /** Studio: a chosen mark leaves its list open beside the paper; a touch on the paper puts it away. */
  private picked() { /* the list stays until the paper is touched */ }
  private kprev = new Map<number, HTMLCanvasElement>();
  private kprevColor = '';
  private kToken = 0;
  /** Knife list: drawn a few at a time, kept until the colour changes, so the panel opens at once. */
  private showKnives() {
    const dpr = udpr(2), W = Math.max(200, this.brushes.clientWidth - 24 || 280), H = 64;
    const col = this.app.color, key = hex(col);
    if (key !== this.kprevColor) { this.kprevColor = key; for (const c of this.kprev.values()) c.dataset.todo = '1'; }
    this.klist.replaceChildren();
    const pending: [HTMLCanvasElement, number][] = [];
    KNIVES.forEach((kb, i) => {
      let c = this.kprev.get(i);
      if (!c) {
        c = makeCanvas(W * dpr, H * dpr); c.dataset.todo = '1'; this.kprev.set(i, c);
        onTap(c, () => {
          this.app.set.brush = i; this.app.set.size = kb.size; this.app.savePrefs(); this.refreshPads();
          for (const [j, x] of this.kprev) x.classList.toggle('sel', j === i);
          this.picked();
        });
      }
      c.classList.toggle('sel', i === this.app.set.brush);
      if (c.dataset.todo) pending.push([c, i]);
      this.klist.append(c);
    });
    const token = ++this.kToken;
    const work = () => {
      if (token !== this.kToken) return;
      const t = performance.now();
      while (pending.length && performance.now() - t < 8) {
        const [c, i] = pending.shift()!, kb = KNIVES[i];
        const g = ctx2d(c); g.clearRect(0, 0, c.width, c.height);
        if (kb.ribbon !== undefined) {
          if (!ribbonReady(kb.ribbon)) continue;
          previewStroke(g, c.width, c.height, kb, col);
        } else if (kb.knifeMode) {
          // the two knives that add no paint: a band of paint, then a channel scraped out of it, or the band pushed
          // and smeared along
          const sz = Math.min(c.height * 0.5, KNIVES[4].size * dpr * 0.9);
          previewStroke(g, c.width, c.height, KNIVES[4], col, sz, 'knife');
          g.save();
          if (kb.knifeMode === 'scrape') {
            const cut = makeCanvas(c.width, c.height);
            previewStroke(ctx2d(cut), c.width, c.height, kb, { r: 0, g: 0, b: 0 }, sz * 0.45);
            g.globalCompositeOperation = 'destination-out'; g.drawImage(cut, 0, 0);
          }
          else { g.globalAlpha = 0.55; g.filter = `blur(${2 * dpr}px)`; g.drawImage(c, c.width * 0.08, 0); }
          g.restore();
        } else previewStroke(g, c.width, c.height, kb, col, Math.min(c.height * 0.5, kb.size * dpr * 0.9), 'knife');
        delete c.dataset.todo;
      }
      if (pending.length) requestAnimationFrame(() => setTimeout(work, 0));
    };
    preloadRibbons().then(() => requestAnimationFrame(() => setTimeout(work, 0)));
  }
  private penPrev = makeCanvas(1, 1);
  private showPen() {
    const app = this.app, box = this.penBox;
    box.replaceChildren();
    const presets = el('div', 'presets');
    PEN_PRESETS.forEach((pp, i) => {
      const b = btn(I.iconNib(i), app.pen.preset === i && !(STUDIO && app.set.brush >= 0) ? 'on' : '');
      onTap(b, () => {
        app.pen = { ...pp };
        if (STUDIO) { app.set.brush = -1; for (const c of this.previews.values()) c.classList.remove('sel'); }
        app.savePrefs(); this.showPen(); this.picked();
      });
      presets.append(b);
    });
    // Studio: the nib as set, the dial that turns it under it, and under that how broad it is
    if (!STUDIO) box.append(presets);
    // live sample of the nib as it is set
    const dpr = udpr(2), H = STUDIO ? 132 : 76;
    const pc = this.penPrev; pc.className = 'penprev';
    box.append(pc);
    // the sample is drawn at the size it is shown, so it is never stretched
    const fitPrev = () => {
      const W = Math.round(pc.clientWidth || Math.max(160, this.brushes.clientWidth - 24) || 240);
      if (pc.width !== W * dpr || pc.height !== H * dpr) { pc.width = W * dpr; pc.height = H * dpr; }
    };
    // the sample stroke is the artist's own wave (~), traced from his drawing (art/icons-v3/pen-wave.png): the pen
    // draws it as set, so its angle and breadth show in the swell and the thin ends
    const WAVE = [[0, .764], [.062, .608], [.125, .495], [.187, .429], [.249, .395], [.313, .389], [.375, .407], [.438, .436],
      [.5, .477], [.562, .52], [.625, .561], [.687, .59], [.749, .603], [.813, .591], [.875, .552], [.938, .473], [1, .353]];
    const sample = (t: number) => {
      // Catmull-Rom through the traced points
      const n = WAVE.length - 1, f = Math.min(n - 1e-9, t * n), i = Math.floor(f), u = f - i;
      const P = (k: number) => WAVE[Math.max(0, Math.min(n, k))];
      const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
      const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
      return { x: cr(p0[0], p1[0], p2[0], p3[0]), y: (cr(p0[1], p1[1], p2[1], p3[1]) - 0.35) / 0.42 };
    };
    const draw = () => {
      fitPrev();
      const g = ctx2d(pc); g.clearRect(0, 0, pc.width, pc.height);
      if (STUDIO) {
        // the calligrapher's measure, all written by the one nib as it is set, nothing eased or corrected:
        //  ٠ dots: one press of the nib's full breadth each, as many as the list's width holds, the first two (from the
        //    right, where the hand starts) corner to corner and the rest drawn gradually apart;
        //  ~ the wave: it leaves and ends along the nib's own edge, so both ends come to a point by themselves, and its
        //    crest and trough run level, so there it is exactly as thick as the line;
        //  _ the line: its ends slant as the dots' sides do.
        const o = app.pen, hp = H * dpr, Wp = pc.width, gap = hp * 0.06, th0 = 0.035 + 0.3 * o.tilt;
        const ww = Wp * 0.86;
        let amp = Math.min(hp * 0.2, ww * 0.2);
        // one size for every angle, and fixed bands, so turning the dial never moves or resizes anything
        const L = Math.max(4, Math.min((hp * 0.92 - 2 * gap - amp) / ((1 - 0.5 * o.tilt) * (2 + Math.SQRT2) + 2 * th0), (Wp * 0.86) / (4.9 * Math.SQRT2 * (1 - 0.5 * o.tilt))));
        const len = L * (1 - 0.5 * o.tilt), th = L * th0;
        const a = (o.preset === 1 ? 0 : o.angle) * Math.PI / 180, ux = Math.cos(a) * len, uy = Math.sin(a) * len;
        const mx = -Math.sin(a) * len, my = Math.cos(a) * len; // the press: across the nib, its full breadth
        const dw = Math.abs(ux) + Math.abs(mx); // one dot's width
        // the wave takes the height the dots and the line leave
        amp = Math.max(amp, Math.min(ww * 0.3, hp * 0.92 - 2 * gap - len * (2 + Math.SQRT2) - 2 * th));
        const bD = len * Math.SQRT2, bW = amp + len + th, bL = len + th;
        const top = (pc.height - (bD + gap + bW + gap + bL)) / 2, cx = Wp / 2;
        const pen = () => new PenWalker(new Painter({ brush: PEN_BRUSH, color: app.color, size: L, flow: 1 }, g, null), { ...o, preset: 0, size: L, isPen: false, docPerScreen: 1 });
        const pt = (x: number, y: number) => ({ x, y, p: 1, tilt: 0, az: 0 });
        // ٠
        const step = dw * 0.28;
        let n = 5;
        while (n > 2 && n * dw + (step * (n - 1) * (n - 2)) / 2 > ww) n--;
        const span = n * dw + (step * (n - 1) * (n - 2)) / 2;
        let x = cx + span / 2 - dw / 2;
        for (let i = 0; i < n; i++) {
          const y = top + bD / 2, w = pen();
          w.feed(pt(x - mx / 2, y - my / 2)); w.feed(pt(x + mx / 2, y + my / 2));
          x -= dw + (i >= 1 ? step * i : 0);
        }
        // ~ in four turns: out along the nib, a level crest, a level trough, back along the nib
        let dx = Math.cos(a), dy = Math.sin(a);
        if (dx < 0 || (Math.abs(dx) < 1e-6 && dy > 0)) { dx = -dx; dy = -dy; }
        const rise = dy <= 0; // the nib slopes up to the right: the wave rises from lower left, else it falls
        const wx = cx - ww / 2, wy = top + bD + gap + (bW - amp) / 2;
        const Y = (v: number) => wy + amp * (rise ? v : 1 - v);
        const P0 = { x: wx, y: Y(1) }, C = { x: wx + ww * 0.4, y: Y(0.12) }, T = { x: wx + ww * 0.7, y: Y(0.62) }, P3 = { x: wx + ww, y: Y(0) };
        const seg = (p0: any, c1: any, c2: any, p1: any, w: PenWalker) => {
          for (let i = 1; i <= 40; i++) {
            const t = i / 40, u = 1 - t;
            w.feed(pt(u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p1.x, u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p1.y));
          }
        };
        const hA = Math.hypot(C.x - P0.x, C.y - P0.y) * 0.38, hB = (T.x - C.x) * 0.42, hC = Math.hypot(P3.x - T.x, P3.y - T.y) * 0.38;
        const wv = pen(); wv.feed(pt(P0.x, P0.y));
        seg(P0, { x: P0.x + dx * hA, y: P0.y + dy * hA }, { x: C.x - (C.x - P0.x) * 0.4, y: C.y }, C, wv);
        seg(C, { x: C.x + hB, y: C.y }, { x: T.x - hB, y: T.y }, T, wv);
        seg(T, { x: T.x + (P3.x - T.x) * 0.4, y: T.y }, { x: P3.x - dx * hC, y: P3.y - dy * hC }, P3, wv);
        // _
        const ly = top + bD + gap + bW + gap + bL / 2, w = pen();
        w.feed(pt(cx - ww / 2 + Math.abs(ux) / 2, ly)); w.feed(pt(cx + ww / 2 - Math.abs(ux) / 2, ly));
        return;
      }
      const size = H * dpr * 0.24;
      const painter = new Painter({ brush: PEN_BRUSH, color: STUDIO ? app.color : { r: 245, g: 245, b: 247 }, size, flow: 1 }, g, null);
      const wk = new PenWalker(painter, { ...app.pen, size, isPen: false, docPerScreen: 1 });
      // room all round for the nib at its broadest
      const pad = size * 0.75, ww = pc.width - pad * 2, hh = pc.height - pad * 2;
      for (let i = 0; i <= 140; i++) {
        const q = sample(i / 140);
        wk.feed({ x: pad + ww * q.x, y: pad + hh * (q.y + 0.04) / 0.98, p: 1, tilt: 0, az: 0 });
      }
    };
    requestAnimationFrame(draw);
    draw();
    if (app.pen.preset === 1 && !STUDIO) return;
    // angle dial and tilt slider, each with a small picture of the nib
    const row = el('div', 'nibrow');
    const dial = el('div', 'dial', '<div class="nib"></div>');
    const nib = dial.firstChild as HTMLElement;
    const tilt = el('div', 'track tilt', '<div class="rail"></div>');
    const tk = el('div', 'knob'); tilt.append(tk);
    const thumb = el('div', 'nibthumb', '<div></div>');
    // Studio: a metal ball rides the ring at the nib's angle, as on the smooth/rough rail
    const dk = el('div', 'dk'); if (STUDIO) dial.append(dk);
    const paint = () => {
      nib.style.transform = `rotate(${app.pen.angle}deg)`;
      dk.style.transform = `rotate(${app.pen.angle}deg) translateX(var(--dr))`;
      tk.style.left = app.pen.tilt * 100 + '%';
      const th = 3 + app.pen.tilt * 18, len = 34 * (1 - 0.5 * app.pen.tilt);
      const d = thumb.firstChild as HTMLElement;
      d.style.width = len + 'px'; d.style.height = th + 'px';
      d.style.transform = `translate(-50%,-50%) rotate(${app.pen.angle}deg)`;
      draw();
    };
    dial.addEventListener('pointerdown', (e) => { e.stopPropagation(); dial.setPointerCapture(e.pointerId); turn(e); });
    dial.addEventListener('pointermove', (e) => { if (dial.hasPointerCapture(e.pointerId)) turn(e); });
    dial.addEventListener('pointerup', () => app.savePrefs());
    const turn = (e: PointerEvent) => {
      const r = dial.getBoundingClientRect();
      let a = (Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180) / Math.PI;
      a = ((a % 180) + 180) % 180; // a nib looks the same turned half way round
      for (const s of [0, 45, 90, 135, 180]) if (Math.abs(a - s) < 3) a = s % 180;
      app.pen.angle = Math.round(a); if (app.pen.preset === 1) app.pen.preset = 2; paint();
    };
    const setTilt = (e: PointerEvent) => { const r = tilt.getBoundingClientRect(); app.pen.tilt = clamp((e.clientX - r.left) / r.width); if (app.pen.preset === 1) app.pen.preset = 2; paint(); };
    tilt.addEventListener('pointerdown', (e) => { e.stopPropagation(); tilt.setPointerCapture(e.pointerId); setTilt(e); });
    tilt.addEventListener('pointermove', (e) => { if (tilt.hasPointerCapture(e.pointerId)) setTilt(e); });
    tilt.addEventListener('pointerup', () => app.savePrefs());
    if (STUDIO) {
      // the dial in the middle; the breadth under it, from fine to broad
      const brow = el('div', 'nibrow breadth');
      brow.append(el('span', 'thin', '<svg viewBox="0 0 28 28"><path d="M4 18 Q14 6 24 12" fill="none" stroke-width="1.6" stroke-linecap="round"/></svg>'), tilt,
        el('span', 'thick', '<svg viewBox="0 0 28 28"><path d="M5 18 Q14 6 23 12" fill="none" stroke-width="6" stroke-linecap="round"/></svg>'));
      const drow = el('div', 'nibrow dialrow'); drow.append(dial);
      box.append(drow, brow);
    } else { row.append(dial, tilt, thumb); box.append(row); }
    paint();
  }
  private renderToken = 0;
  private groupBtns: HTMLButtonElement[] = [];
  /** The brushes of the tool in hand: Studio shows one list, Sketch the family g from its column. */
  private showList(g = -1) {
    const t = this.app.tool;
    const groups = STUDIO ? TOOL_GROUPS[t] ?? [] : [g < 0 ? 0 : g];
    this.groupBtns.forEach((b, i) => b.classList.toggle('on', !STUDIO && i === g));
    // previews wear the colour in hand (black for charcoal) and the tool's way of laying it
    const ink = this.app.inkColor();
    // each sample remembers the ink it was drawn in: going from the charcoal (always black) to another tool and back
    // redraws nothing that is already right
    const key = hex(ink) + (t === 'paint' ? 's' : '') + ':' + udpr(2);
    const list = STUDIO ? toolBrushes(t) : BRUSHES.filter((b) => groups.includes(fam(b))), sel = this.app.set.brush;
    this.blist.replaceChildren();
    const token = ++this.renderToken;
    const dpr = udpr(2);
    const W = STUDIO ? Math.max(110, this.blist.clientWidth || 130) : Math.max(160, this.blist.clientWidth || 180);
    const H = STUDIO ? parseFloat(this.root.style.getPropertyValue('--rowh')) || 32 : 58;
    const pending: [HTMLCanvasElement, number][] = [];
    for (const br of list) {
      let c = this.previews.get(br.id);
      if (!c) {
        c = makeCanvas(W * dpr, H * dpr);
        this.previews.set(br.id, c);
        const id = br.id;
        onTap(c, () => this.pickBrush(id));
      }
      c.classList.toggle('sel', br.id === sel);
      if (c.dataset.ink !== key) pending.push([c, br.id]);
      this.blist.append(c);
    }
    const work = () => {
      if (token !== this.renderToken) return;
      const t0 = performance.now();
      while (pending.length && performance.now() - t0 < 8) {
        const [c, id] = pending.shift()!;
        const g2 = ctx2d(c); g2.clearRect(0, 0, c.width, c.height);
        previewStroke(g2, c.width, c.height, BRUSHES[id], STUDIO ? ink : { r: 244, g: 244, b: 246 }, undefined, t === 'paint' ? 'soft' : '');
        c.dataset.ink = key;
      }
      if (pending.length) requestAnimationFrame(() => setTimeout(work, 0));
    };
    // the samples are drawn after the frame that shows the tool chosen and its glow
    requestAnimationFrame(() => setTimeout(work, 0));
    const selEl = this.previews.get(sel);
    if (selEl && list.some((b) => b.id === sel)) requestAnimationFrame(() => selEl.scrollIntoView({ block: 'nearest' }));
  }
  private rememberBrushSettings() {
    const s = this.app.set as any;
    s.mem ??= {};
    s.mem[s.brush] = [s.size, s.opacity];
  }
  private pickBrush(id: number) {
    const s = this.app.set as any;
    this.rememberBrushSettings();
    s.brush = id;
    const m = s.mem?.[id];
    if (m) { s.size = m[0]; s.opacity = m[1]; }
    else if (this.app.tool !== 'smudge' && this.app.tool !== 'eraser' && this.app.tool !== 'roller') { s.size = BRUSHES[id].size; s.opacity = this.app.tool === 'paint' ? 1 : BRUSHES[id].opacity; }
    this.app.savePrefs();
    this.refreshPads();
    for (const [bid, c] of this.previews) c.classList.toggle('sel', bid === id);
    for (const c of this.stampGrid.children) (c as HTMLElement).classList.toggle('sel', +(c as HTMLElement).dataset.id! === id);
    if (this.app.tool === 'roller') for (const c of this.unitGrid.querySelectorAll<HTMLElement>('.stamp')) c.classList.toggle('sel', +c.dataset.id! === id);
    if (this.app.tool === 'pen') this.penBox.querySelectorAll('.presets .ib').forEach((b) => b.classList.remove('on'));
    this.picked();
  }

  // ---------------------------------------------------------------- colours
  private wheel = makeCanvas(1, 1);
  private shadesRow = el('div', 'swrow');
  private recentRow = el('div', 'swrow recent');
  private buildColors() {
    const p = this.colors; p.id = 'colors';
    this.wheel.className = 'wheel';
    if (STUDIO) this.scopeImg();
    p.append(this.wheel, this.shadesRow, this.recentRow);
    p.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(p);
    let mode: 'ring' | 'sv' | null = null;
    const pick = (e: PointerEvent, start = false) => {
      const r = this.wheel.getBoundingClientRect();
      const x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
      const R = (r.width / 2) * this.wheelFill, d = Math.hypot(x, y), half = R * 0.8 * 0.9;
      if (start) mode = d > R * 0.8 ? 'ring' : d <= half + 6 ? 'sv' : null;
      if (mode === 'ring') this.hsv.h = ((Math.atan2(y, x) * 180) / Math.PI + 450) % 360;
      else if (mode === 'sv') {
        // the shades fill a round disc: a finger past its edge slides along the rim
        let px = x, py = y; const k = Math.hypot(px, py);
        if (k > half) { px *= half / k; py *= half / k; }
        this.hsv.s = clamp((px + half) / (2 * half)); this.hsv.v = clamp(1 - (py + half) / (2 * half));
      }
      else return;
      this.base = hsvToRgb(this.hsv.h, this.hsv.s, this.hsv.v);
      this.app.useColor(this.base);
      this.drawWheel();
    };
    this.wheel.addEventListener('pointerdown', (e) => { this.wheel.setPointerCapture(e.pointerId); pick(e, true); });
    this.wheel.addEventListener('pointermove', (e) => { if (this.wheel.hasPointerCapture(e.pointerId)) pick(e); });
    this.wheel.addEventListener('pointerup', () => { mode = null; this.app.useColor(this.app.color, true); });
  }
  private scope: HTMLImageElement | null = null;
  /** The scope picture, once it is in (the wheel is drawn again when it arrives). */
  private scopeImg() {
    if (!this.scope) {
      this.scope = new Image();
      this.scope.onload = () => { if (this.colors.classList.contains('open')) this.drawWheel(); };
      this.scope.src = 'ui/scope.webp';
    }
    return this.scope.complete && this.scope.naturalWidth ? this.scope : null;
  }
  private drawWheel() {
    // Studio: the wheel spans the three columns, 51% of the screen's short side (the law, docs/orders.md ch. 1); one
    // size and one place, never measured from the panel while it rises
    let W = 236;
    if (STUDIO) {
      // ...and upright it rises no higher than the middle of the screen (a tall tablet): the wheel and its two rows of
      // squares (about a quarter of its width) fit between there and the tabs
      // (the artist's note: on an upright tablet too it spans the three columns whole, never smaller)
      W = Math.round(51 * Math.min(z(innerWidth), z(innerHeight)) / 100);
    }
    // the canvas reaches a little beyond the wheel all round, so the scope on the ring is never cut at the edge;
    // the wheel itself keeps its size and place
    const P = STUDIO ? 16 : 0;
    this.wheel.style.width = this.wheel.style.height = W + 2 * P + 'px';
    this.wheel.style.margin = -P + 'px';
    this.wheelFill = W / (W + 2 * P);
    const dpr = udpr(3), S = Math.round(W * dpr), SP = Math.round((W + 2 * P) * dpr);
    const c = this.wheel;
    if (c.width !== SP) { c.width = c.height = SP; }
    const g = ctx2d(c), R = S / 2, rin = R * 0.8;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, SP, SP);
    g.setTransform(1, 0, 0, 1, (SP - S) / 2, (SP - S) / 2);
    // hue ring with a bevel
    const cg = (g as any).createConicGradient ? g.createConicGradient(-Math.PI / 2, R, R) : null;
    if (cg) {
      for (let i = 0; i <= 12; i++) cg.addColorStop(i / 12, rgbStr(hsvToRgb(i * 30, 1, 1)));
      g.fillStyle = cg;
      g.beginPath(); g.arc(R, R, R - 2 * dpr, 0, Math.PI * 2); g.arc(R, R, rin, 0, Math.PI * 2, true); g.fill();
    } else {
      for (let a = 0; a < 360; a += 2) {
        g.fillStyle = rgbStr(hsvToRgb(a, 1, 1));
        g.beginPath(); g.arc(R, R, R - 2 * dpr, ((a - 91) * Math.PI) / 180, ((a - 88) * Math.PI) / 180); g.arc(R, R, rin, ((a - 88) * Math.PI) / 180, ((a - 91) * Math.PI) / 180, true); g.fill();
      }
    }
    const bevel = g.createRadialGradient(R, R * 0.7, rin * 0.6, R, R, R);
    bevel.addColorStop(0.7, 'rgba(255,255,255,0)'); bevel.addColorStop(0.86, 'rgba(255,255,255,.22)'); bevel.addColorStop(1, 'rgba(0,0,0,.28)');
    g.fillStyle = bevel; g.beginPath(); g.arc(R, R, R - 2 * dpr, 0, Math.PI * 2); g.arc(R, R, rin, 0, Math.PI * 2, true); g.fill();
    // the shades of the hue, in a round disc inside the ring
    const half = rin * 0.9, x0 = R - half, y0 = R - half, w = half * 2;
    g.save();
    g.beginPath(); g.arc(R, R, half, 0, Math.PI * 2); g.clip();
    g.fillStyle = rgbStr(hsvToRgb(this.hsv.h, 1, 1)); g.fillRect(x0, y0, w, w);
    let gr = g.createLinearGradient(x0, 0, x0 + w, 0); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(x0, y0, w, w);
    gr = g.createLinearGradient(0, y0, 0, y0 + w); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, '#000');
    g.fillStyle = gr; g.fillRect(x0, y0, w, w);
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = dpr; g.beginPath(); g.arc(R, R, half, 0, Math.PI * 2); g.stroke();
    // markers: Studio aims with a sniper's scope (the colour shows through its open middle); elsewhere a ring
    const scope = STUDIO ? this.scopeImg() : null;
    const ring = (x: number, y: number, col: string) => {
      if (scope) {
        // the artist's note: the scope's open middle (65.6% of its picture, inside its rim) as wide as the hue ring is
        // thick, on the ring and on the disc of shades alike
        const S = Math.round((R - 2 * dpr - rin) / 0.656);
        g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 3 * dpr; g.shadowOffsetY = dpr;
        g.drawImage(scope, x - S / 2, y - S / 2, S, S); g.restore();
        return;
      }
      g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 4 * dpr;
      g.lineWidth = 3 * dpr; g.strokeStyle = '#fff'; g.fillStyle = col;
      g.beginPath(); g.arc(x, y, 8 * dpr, 0, Math.PI * 2); g.fill(); g.stroke(); g.restore();
    };
    const ha = ((this.hsv.h - 90) * Math.PI) / 180, hr = (R - 2 * dpr + rin) / 2;
    ring(R + Math.cos(ha) * hr, R + Math.sin(ha) * hr, rgbStr(hsvToRgb(this.hsv.h, 1, 1)));
    {
      let px = (this.hsv.s * 2 - 1) * half, py = ((1 - this.hsv.v) * 2 - 1) * half; const k = Math.hypot(px, py);
      if (k > half) { px *= half / k; py *= half / k; }
      ring(R + px, R + py, rgbStr(this.base));
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    this.drawSwatches();
  }
  /** The wheel's share of its canvas (the rest is room for the scope). */
  private wheelFill = 1;
  private drawSwatches() {
    const cur = hex(this.app.color);
    this.shadesRow.replaceChildren();
    // one square glows, never several: shades can repeat (every dark shade of black is black), so the colour's own
    // place in the row wins, then the first that matches; a recent colour glows only when no shade does
    const shades = (STUDIO ? [0.82, 0.6, 0.38, 0.18, 0, -0.3, -0.56, -0.82] : [0.82, 0.62, 0.42, 0.22, 0, -0.22, -0.42, -0.62, -0.82]).map((t) => roundRgb(shade(this.base, t)));
    const hs = shades.map(hex), pick = hs[4] === cur ? 4 : hs.indexOf(cur);
    for (let i = 0; i < shades.length; i++) {
      const c = shades[i], h = hs[i];
      const s = el('div', 'sw' + (i === pick ? ' sel' : ''));
      s.style.background = h;
      onTap(s, () => { this.app.useColor(c, true); this.drawSwatches(); });
      this.shadesRow.append(s);
    }
    this.recentRow.replaceChildren();
    let lit = pick >= 0;
    // Studio: two rows of eight squares under the wheel, as wide as it
    // (the law, ch. 1, rule 7): always eight; until eight colours have been used, a painter's basic colours fill the rest
    const BASIC = ['#000000', '#ffffff', '#d62828', '#f7c600', '#1d4ed8', '#2a9d4b', '#f77f00', '#7b3f00'];
    const recents = STUDIO ? [...this.app.recent, ...BASIC.filter((b) => !this.app.recent.includes(b))].slice(0, 8) : this.app.recent;
    for (const h of recents) {
      const on = !lit && h === cur; if (on) lit = true;
      const s = el('div', 'sw' + (on ? ' sel' : ''));
      s.style.background = h;
      onTap(s, () => { const c = parseHex(h); this.base = c; this.hsv = rgbToHsv(c); this.app.useColor(c); this.drawWheel(); });
      this.recentRow.append(s);
    }
  }
  private colorTimer = 0;
  private cupTimer = 0;
  refreshColor() {
    if (!STUDIO) this.drop.innerHTML = I.iconDrop(this.app.color);
    this.refreshPads();
    if (this.colors.classList.contains('open')) this.drawSwatches();
    if (STUDIO) {
      // icons first; the brush samples once the colour has settled
      tintAll(this.root, this.app.color);
      clearTimeout(this.cupTimer); this.cupTimer = window.setTimeout(() => this.refreshCup(), 120);
      clearTimeout(this.colorTimer);
      this.colorTimer = window.setTimeout(() => { if (this.brushes.classList.contains('open')) this.fillOptions(); }, 250);
    }
  }

  // ---------------------------------------------------------------- layers
  private llist = el('div', 'llist');
  private plusBtn = btn(I.iconPlus());
  private thumbs = new Map<Layer, { c: HTMLCanvasElement; v: number }>();
  /** Studio: the layers are held still (no adding, renaming, moving or deleting) until the purple button is tapped again. */
  private held = STUDIO && localStorage.getItem('layersHeld') === '1';
  /** The layers are being watched only (the red button): nothing on them may change. */
  layersHeld() { return this.held; }
  private holdBtn = btn('');
  private mergeBtn = btn('');
  private insertBtn = btn('');
  private sbar = el('div', 'lsbar', '<div></div>');
  private buildLayers() {
    const p = this.layers; p.id = 'layers';
    const head = el('div', 'head');
    if (STUDIO) {
      // read from the right: a new layer; a file, a text, a note… from the device; hold the layers still
      this.plusBtn.innerHTML = I.pic('b-addlayer');
      this.insertBtn.innerHTML = I.pic('b-insert');
      onTap(this.plusBtn, () => { if (!this.held) this.addLayer(); });
      onTap(this.insertBtn, () => { if (!this.held) this.toggleAdd(); });
      this.mergeBtn.innerHTML = I.pic('b-merge');
      onTap(this.mergeBtn, () => { if (this.held) { this.app.flashIcon('lock'); return; } this.app.mergeSelected(); });
      onTap(this.holdBtn, () => {
        this.app.commitFloat(); this.app.endResize();
        this.held = !this.held; localStorage.setItem('layersHeld', this.held ? '1' : '0');
        this.renameFor = null; this.menuFor = null; this.addMenu.classList.remove('open');
        this.refreshLayers();
      }, () => this.showGuide()); // a long press: the guide video
      // orders v8, ch. 5, read from the right: a new (shining) layer nearest the hand, merge, hold (the red hand), and
      // the insert last, at the left
      head.append(this.insertBtn, this.holdBtn, this.mergeBtn, this.plusBtn);
    } else {
      onTap(this.plusBtn, () => this.addLayer());
      head.append(this.plusBtn);
    }
    p.append(head, this.llist);
    if (STUDIO) {
      // a bar at the side shows where the list stands and can be dragged
      p.append(this.sbar);
      const th = this.sbar.firstChild as HTMLElement;
      this.llist.addEventListener('scroll', () => this.placeBar());
      th.addEventListener('pointerdown', (e) => {
        e.stopPropagation(); th.setPointerCapture(e.pointerId);
        const y0 = e.clientY, s0 = this.llist.scrollTop, L = this.llist;
        const mv = (ev: PointerEvent) => { L.scrollTop = s0 + ((ev.clientY - y0) * L.scrollHeight) / L.clientHeight; };
        const up = () => { th.removeEventListener('pointermove', mv); th.removeEventListener('pointerup', up); };
        th.addEventListener('pointermove', mv); th.addEventListener('pointerup', up);
      });
    }
    p.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(p);
  }
  private placeBar() {
    const L = this.llist, th = this.sbar.firstChild as HTMLElement;
    const r = L.getBoundingClientRect(), pr = this.layers.getBoundingClientRect();
    const show = L.scrollHeight > L.clientHeight + 2;
    this.sbar.style.display = show ? '' : 'none';
    if (!show) return;
    const rh = z(r.height);
    this.sbar.style.top = z(r.top - pr.top) + 'px'; this.sbar.style.height = rh + 'px';
    const h = Math.max(28, (L.clientHeight / L.scrollHeight) * rh);
    th.style.height = h + 'px';
    th.style.transform = `translateY(${(L.scrollTop / (L.scrollHeight - L.clientHeight)) * (rh - h)}px)`;
  }
  /** The mark of what a layer holds: a picture, a table, a sound… */
  private static kindOf(l: Layer) { return l.kind ?? (l.media ? l.media.kind : l.text ? 'text' : ''); }
  // Studio: what "+" can add, each on its own layer
  private addMenu = el('div', 'panel');
  private toggleAdd() {
    const m = this.addMenu;
    if (m.classList.contains('open')) { m.classList.remove('open'); return; }
    if (!m.childElementCount) {
      m.id = 'addmenu';
      m.addEventListener('pointerdown', (e) => e.stopPropagation());
      const go = (f: (ins: typeof import('./inserts'), app: App) => unknown) => async () => {
        m.classList.remove('open'); this.closePanels();
        const ins = await import('./inserts');
        await f(ins, this.app);
        this.refreshLayers();
      };
      // a picture from the device or straight from the camera: one icon, two choices
      const photo = el('div', 'subpick');
      const gal = btn(I.pic('image')), cam = btn(I.pic('camera')), lay = btn(I.pic('s-psd'));
      onTap(gal, go((x, a) => x.insertPhoto(a)));
      onTap(cam, go((x, a) => x.insertCamera(a)));
      onTap(lay, go((x, a) => x.insertPsd(a)));
      // Studio: one row reaching left from the picture item: the camera, the pictures, then PSD
      if (STUDIO) photo.append(cam, gal, lay); else photo.append(gal, cam, lay);
      // read from the right: new layer, text, note, table / PDF, picture, video, sound
      const items: [string, () => void][] = [
        [I.pic('blank'), () => { m.classList.remove('open'); this.addLayer(); }],
        [I.pic('text'), go((x, a) => x.insertText(a))],
        [I.pic('note'), go((x, a) => x.insertNote(a))],
        [I.pic('table'), go((x, a) => x.insertTable(a))],
        [I.pic('pdf'), go((x, a) => x.insertPdf(a))],
        [I.pic('addimg'), () => { photo.classList.toggle('open'); const it = m.querySelector('.a-addimg') as HTMLElement; photo.style.setProperty('--subtop', (STUDIO ? z(it.getBoundingClientRect().top - m.getBoundingClientRect().top) : it.offsetTop) + 'px'); }],
        [I.pic('video'), go((x, a) => x.insertVideo(a))],
        [I.pic('audio'), go((x, a) => x.insertAudio(a))],
      ];
      // each item is named by its picture, so a screen on its side can show them as one column in its own order
      const names = ['blank', 'text', 'note', 'table', 'pdf', 'addimg', 'video', 'audio'];
      // Studio: the items in a column of their own that may scroll, so the picture's sources beside it are never cut
      const host = STUDIO ? el('div', 'acol') : m;
      items.forEach(([svg, f], i) => { const b = btn(svg, 'a-' + names[i]); onTap(b, f); host.append(b); });
      if (host !== m) m.append(host);
      m.append(photo);
      this.root.append(m);
    }
    m.querySelector('.subpick')?.classList.remove('open');
    m.classList.add('open');
    if (STUDIO) {
      // one column in column 3 (orders v8, ch. 5, and the artist's note): its top level with the top of the layers'
      // head, its foot with the foot of the layers; what does not fit is scrolled with a finger
      const st = this.root.style, px = (k: string) => parseFloat(st.getPropertyValue(k)) || 0;
      const L = this.layers.getBoundingClientRect(), H = z(innerHeight);
      const headPic = this.layers.querySelector('.head .pic')?.getBoundingClientRect();
      const top = z(headPic ? headPic.top : L.top), foot = z(L.bottom), colw = px('--colw') || 58, vm = px('--vm') || 4.04;
      const room = Math.max(colw, foot - top), btnS = colw * 0.7; // the artist's notes: clear on a busy picture, yet a few pixels smaller and closer together, so more fit; the rest is scrolled
      m.style.setProperty('--abtn', btnS.toFixed(2) + 'px');
      m.style.setProperty('--acolh', room.toFixed(2) + 'px');
      // the gap between the icons gives way first, so the last one is never cut on a short column (artist's note)
      const n = [...m.querySelectorAll<HTMLElement>('.acol > .ib')].filter((b) => getComputedStyle(b).display !== 'none').length || 7;
      m.style.setProperty('--agap', clamp((room - n * btnS) / Math.max(1, n - 1), 0, vm * 1.6).toFixed(2) + 'px');
      m.style.left = px('--colx') + 'px'; m.style.width = colw + 'px'; m.style.right = 'auto';
      m.style.top = top + 'px'; m.style.bottom = 'auto';
    }
  }
  private thumbSize() {
    const d = this.app.doc, H = STUDIO ? 42 : 54, W = clamp((d.w / d.h) * H, STUDIO ? 24 : 30, STUDIO ? 70 : 110);
    return { W, H };
  }
  private thumbFor(l: Layer) {
    const { W, H } = this.thumbSize(), dpr = udpr(2);
    let t = this.thumbs.get(l);
    if (!t || t.c.width !== Math.round(W * dpr)) { t = { c: makeCanvas(W * dpr, H * dpr), v: -1 }; this.thumbs.set(l, t); }
    if (t.v !== l.version) {
      const g = ctx2d(t.c);
      g.fillStyle = '#fff'; g.fillRect(0, 0, t.c.width, t.c.height);
      // light checker so transparent areas read as transparent
      g.fillStyle = '#e4e4e8';
      const q = 6 * dpr;
      for (let y = 0; y < t.c.height; y += q) for (let x = (y / q) % 2 ? q : 0; x < t.c.width; x += q * 2) g.fillRect(x, y, q, q);
      g.imageSmoothingQuality = 'high';
      g.drawImage(l.canvas, 0, 0, t.c.width, t.c.height);
      t.v = l.version;
    }
    t.c.style.width = W + 'px'; t.c.style.height = H + 'px';
    return t.c;
  }
  private thumbTimer = 0;
  refreshThumbs() {
    if (!this.layers.classList.contains('open')) return;
    clearTimeout(this.thumbTimer);
    this.thumbTimer = window.setTimeout(() => this.app.doc.layers.forEach((l) => this.thumbFor(l)), 120);
  }
  refreshLayers() {
    const doc = this.app.doc;
    this.plusBtn.classList.toggle('dim', doc.layers.length >= doc.maxLayers() || this.held);
    if (STUDIO) {
      this.holdBtn.innerHTML = I.pic(this.held ? 'b-lockon' : 'b-lockoff');
      this.insertBtn.classList.toggle('dim', this.held);
      this.mergeBtn.classList.toggle('dim', this.held || (this.app.float?.layers.length ?? 0) < 2);
      this.layers.classList.toggle('held', this.held);
    }
    if (!this.layers.classList.contains('open')) { this.renameFor = null; return; }
    const keep = this.llist.scrollTop;
    this.llist.replaceChildren();
    for (let i = doc.layers.length - 1; i >= 0; i--) {
      const l = doc.layers[i];
      const row = el('div', 'lrow' + (i === doc.active || this.app.floatHas(l) ? ' sel' : '') + (l.visible ? '' : ' hidden'));
      // each layer wears a faint wash of its own colour, as in design programs: the row stays see-through
      if (STUDIO) row.style.setProperty('--tag', String(hueFor(doc, l)));
      if (STUDIO) {
        const tw = el('div', 'tw'); tw.append(this.thumbFor(l));
        const k = UI.kindOf(l);
        if (k) tw.insertAdjacentHTML('beforeend', I.pic('k-' + k).replace('class="pic"', 'class="pic kind"'));
        row.append(tw);
      } else row.append(this.thumbFor(l));
      const badges = el('div', 'badges');
      if (!l.visible) {
        // the closed eye opens with a tap
        const eye = el('span', 'tapeye', I.iconEye(false));
        onTap(eye, () => { l.visible = true; this.app.doc.emit('layers'); this.refreshLayers(); });
        badges.append(eye);
      }
      if (l.locked) badges.insertAdjacentHTML('beforeend', I.iconLock(true));
      if (STUDIO && this.app.shield?.layer === l) {
        // the shield: lit within when it guards the inside, lit around when it guards the outside; a tap lifts it
        const inner = this.app.shield.mode === 'in';
        const sh = el('span', 'tapshield' + (inner ? ' in' : ' out'), I.pic(inner ? 'shield-in' : 'shield-out'));
        onTap(sh, () => this.app.clearShield());
        badges.append(sh);
      }
      if (l.name) { const nm = el('span', 'lname'); nm.textContent = l.name; row.append(nm); }
      row.append(badges);
      if (STUDIO && !this.held) {
        // three dots: give the layer a name, a number or a sign
        const dots = el('span', 'ldots', '<svg viewBox="0 0 8 24"><circle cx="4" cy="5" r="2.2"/><circle cx="4" cy="12" r="2.2"/><circle cx="4" cy="19" r="2.2"/></svg>');
        onTap(dots, () => { this.renameFor = this.renameFor === l ? null : l; this.renameFocus = !!this.renameFor; this.refreshLayers(); });
        row.append(dots);
      }
      this.rowEvents(row, l);
      this.llist.append(row);
      if (this.renameFor === l) this.llist.append(this.renameRow(l));
      if (this.menuFor === l) this.llist.append(this.layerMenu(l));
    }
    // background
    const bg = el('div', 'lrow bg' + (doc.active === -1 ? ' sel' : '') + (doc.bgVisible ? '' : ' hidden'));
    const { W, H } = this.thumbSize();
    const sw = el('canvas') as HTMLCanvasElement;
    sw.width = W; sw.height = H; sw.style.width = W + 'px'; sw.style.height = H + 'px';
    const g = ctx2d(sw); g.fillStyle = doc.bgColor; g.fillRect(0, 0, W, H);
    bg.append(sw);
    const bd = el('div', 'badges');
    if (!doc.bgVisible) bd.insertAdjacentHTML('beforeend', I.iconEye(false));
    bg.append(bd);
    onTap(bg, () => {
      this.app.commitFloat();
      // the first tap chooses the background and shows its buttons at once; a tap on it again puts them away
      if (doc.active === -1) { this.menuFor = this.menuFor === 'bg' ? null : 'bg'; }
      else { doc.active = -1; this.menuFor = 'bg'; this.app.startResize(); }
      this.refreshLayers();
      // its buttons are the list's last row: on a short list (a phone on its side) they are scrolled into sight
      if (this.menuFor === 'bg') this.llist.scrollTop = this.llist.scrollHeight;
    });
    this.llist.append(bg);
    if (this.menuFor === 'bg') this.llist.append(this.bgMenu()); else this.bgMenuBorn = 0;
    this.llist.scrollTop = keep;
    if (STUDIO) requestAnimationFrame(() => this.placeBar());
  }
  private rowEvents(row: HTMLElement, l: Layer) {
    const app = this.app, doc = app.doc;
    let x0 = 0, y0 = 0, dragging = false, id = -1, shift = false, armed = false, timer = 0;
    const disarm = () => { clearTimeout(timer); armed = false; row.classList.remove('armed'); };
    row.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (id !== -1) return;
      x0 = e.clientX; y0 = e.clientY; dragging = false; armed = false; id = e.pointerId;
      shift = modifiers([e.pointerId]).shift;
      if (!STUDIO) { armed = true; row.setPointerCapture(e.pointerId); return; } // Sketch: a drag moves the layer at once
      // Studio: a swipe scrolls the list; only a finger held a moment on a layer picks it up to move it
      if (this.held) return;
      const pid = e.pointerId;
      timer = window.setTimeout(() => {
        if (id !== pid || wasModifier(pid)) return;
        armed = true; row.classList.add('armed');
        try { row.setPointerCapture(pid); } catch { /* the finger already left */ }
      }, 380);
    });
    // once a layer is picked up the list must not scroll under it
    if (STUDIO) row.addEventListener('touchmove', (e) => { if (armed || dragging) e.preventDefault(); }, { passive: false });
    row.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dy = e.clientY - y0;
      if (!armed) { if (Math.hypot(e.clientX - x0, dy) > 10) clearTimeout(timer); return; }
      // the held finger served as Shift for a tap on another layer: it is not moving this one
      if (STUDIO && !dragging && wasModifier(id)) { disarm(); return; }
      if (!dragging && Math.abs(dy) > 8 && !this.held) { dragging = true; row.classList.add('drag'); }
      if (dragging) row.style.transform = `translateY(${z(dy)}px)`;
    });
    const end = (e: PointerEvent, cancel: boolean) => {
      if (e.pointerId !== id) return;
      id = -1;
      disarm();
      if (dragging) {
        // drop: count rows whose centre lies above the dragged row's centre
        dragging = false;
        const rect = row.getBoundingClientRect(), cy = rect.top + rect.height / 2;
        const rows = [...this.llist.querySelectorAll('.lrow:not(.bg)')].filter((r) => r !== row);
        let above = 0;
        for (const r of rows) { const b = r.getBoundingClientRect(); if (b.top + b.height / 2 < cy) above++; }
        const from = doc.indexOf(l), to = clamp(doc.layers.length - 1 - above, 0, doc.layers.length - 1);
        row.classList.remove('drag'); row.style.transform = '';
        if (from !== to) this.moveLayer(from, to);
        else this.refreshLayers();
        return;
      }
      // the list was scrolled, or the finger only held another tap's Shift: no tap
      if (cancel || Math.hypot(e.clientX - x0, e.clientY - y0) > 12) return;
      if (STUDIO && wasModifier(e.pointerId)) return;
      this.rowTap(l, shift || modifiers([e.pointerId]).shift);
    };
    row.addEventListener('pointerup', (e) => end(e, false));
    row.addEventListener('pointercancel', (e) => end(e, true));
  }
  /** Taps counted on one layer: two put on an inner shield, three an outer one. */
  private tapSeq: { l: Layer; n: number; t: number; timer: number; pending?: () => void } | null = null;
  private static TAP_GAP = 300;
  private rowTap(l: Layer, shiftTap: boolean) {
    const app = this.app, doc = app.doc;
    if (doc.indexOf(l) < 0) return;
    app.endResize();
    // watching only: the list shows the layers, a tap changes nothing
    if (STUDIO && this.held) { this.app.flashIcon('lock'); return; }
    if (!STUDIO) {
      const i = doc.indexOf(l);
      app.commitFloat();
      if (doc.active === i) this.menuFor = this.menuFor === l ? null : l;
      else { doc.active = i; this.menuFor = null; }
      this.refreshLayers();
      return;
    }
    // the chosen layer shows its frame; with a Shift finger on the glass it joins the selection
    if (shiftTap && app.float) { this.flushTaps(); this.menuFor = null; app.startFloat(doc.indexOf(l), true); return; }
    const now = performance.now(), q = this.tapSeq;
    if (q && q.l === l && now - q.t < UI.TAP_GAP) {
      // another tap on the same layer: no menu; the count decides the shield
      clearTimeout(q.timer); q.pending = undefined; q.n++; q.t = now;
      if (q.n >= 3) { this.tapSeq = null; this.putShield(l, 'out'); return; }
      q.timer = window.setTimeout(() => { this.tapSeq = null; this.putShield(l, 'in'); }, UI.TAP_GAP);
      return;
    }
    this.flushTaps();
    const act = () => this.selectTap(l);
    if (doc.active === doc.indexOf(l)) {
      // a tap on the chosen layer opens its menu: it waits a breath, in case more taps follow
      const seq = { l, n: 1, t: now, timer: 0, pending: act as (() => void) | undefined };
      seq.timer = window.setTimeout(() => { if (this.tapSeq === seq) this.tapSeq = null; seq.pending?.(); }, UI.TAP_GAP);
      this.tapSeq = seq;
    } else {
      // choosing another layer happens at once
      act();
      this.tapSeq = { l, n: 1, t: now, timer: 0 };
    }
  }
  /** A tap still waiting (a menu to open) is done now, before anything else. */
  private flushTaps() {
    const q = this.tapSeq;
    if (!q) return;
    this.tapSeq = null; clearTimeout(q.timer);
    q.pending?.();
  }
  /** One tap on a layer (Studio): choose it and show its frame; on the chosen layer, open its menu. */
  private selectTap(l: Layer) {
    const app = this.app, doc = app.doc, i = doc.indexOf(l);
    if (i < 0) return;
    // a second tap on the chosen layer opens its menu (eye, lock, copy, bin) — hidden layers too
    const was = doc.active === i;
    if (was && (app.floatHas(l) || !l.visible || l.locked)) this.menuFor = this.menuFor === l || this.held ? null : l;
    else if (l.visible && !l.locked) {
      this.menuFor = null; app.startFloat(i);
      // an empty layer has nothing to frame: a second tap opens its menu all the same
      if (!app.floatHas(l)) { doc.active = i; if (was && !this.held) this.menuFor = l; }
    } else { app.commitFloat(); doc.active = i; this.menuFor = this.held ? null : l; }
    this.refreshLayers();
  }
  /** Shield a layer's shapes: the inside (`in`) or all around them (`out`). An empty layer has nothing to shield. */
  private putShield(l: Layer, mode: 'in' | 'out') {
    const app = this.app;
    if (app.doc.indexOf(l) < 0) return;
    if (!app.contentBox(l)) { this.note('shield: empty layer'); return; }
    this.menuFor = null;
    app.setShield(l, mode);
    this.refreshLayers();
  }
  private renameFor: Layer | null = null;
  private renameFocus = false;
  /** A field with the keyboard for the layer's name, and a tick to keep it (left empty, the name goes). */
  private renameRow(l: Layer) {
    const row = el('div', 'lrename');
    const inp = el('input') as HTMLInputElement;
    inp.type = 'text'; inp.dir = 'auto'; inp.maxLength = 24; inp.value = l.name ?? ''; inp.enterKeyHint = 'done';
    const ok = btn(I.iconCheck());
    const done = () => {
      const v = inp.value.trim();
      if (v) l.name = v; else delete l.name;
      this.renameFor = null;
      this.app.doc.emit('layers');
      this.refreshLayers();
    };
    onTap(ok, done);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(); } });
    inp.addEventListener('pointerdown', (e) => e.stopPropagation());
    row.append(inp, ok);
    // the keyboard comes up only when the dots were tapped, never when the list is merely drawn again
    if (this.renameFocus) { this.renameFocus = false; setTimeout(() => { inp.focus(); inp.select(); }, 30); }
    return row;
  }
  private layerMenu(l: Layer) {
    const app = this.app, doc = app.doc;
    const m = el('div', 'lmenu');
    const dup = btn(I.iconDuplicate()); onTap(dup, () => this.duplicate(l));
    const eye = btn(I.iconEye(l.visible)); onTap(eye, () => { l.visible = !l.visible; doc.emit('layers'); this.refreshLayers(); });
    const lock = btn(I.iconLock(l.locked)); onTap(lock, () => {
      // a layer locked while it is in hand is let go first: from now on it stays where it is
      if (!l.locked && app.floatHas(l)) app.commitFloat();
      l.locked = !l.locked; doc.emit('layers'); this.refreshLayers();
    });
    const del = btn(I.iconTrash()); onTap(del, () => this.deleteLayer(l));
    if (l.media) eye.addEventListener('pointerup', () => { if (!l.visible) l.media!.el.pause(); });
    if (doc.layers.length >= doc.maxLayers()) dup.classList.add('dim');
    m.append(dup, eye, lock, del);
    return m;
  }
  private bgMenuBorn = 0;
  private bgMenu() {
    const app = this.app, doc = app.doc;
    const m = el('div', 'lmenu');
    // the buttons show at the first tap on the background; a second tap out of habit, landing where they now stand,
    // must not press one of them
    const born = this.bgMenuBorn ||= performance.now(), early = () => performance.now() - born < 380;
    const eye = btn(I.iconEye(doc.bgVisible)); onTap(eye, () => { if (early()) return; doc.bgVisible = !doc.bgVisible; doc.emit('layers'); this.refreshLayers(); });
    if (STUDIO) {
      // the broom: the first sweep takes every layer away (two fingers bring them back); the second starts afresh,
      // white paper the size of the screen; then the clean tools stand in its place: nothing left to sweep
      const fresh = app.pristine();
      const broom = btn(I.pic(fresh ? 'ready' : 'broom'));
      onTap(broom, () => {
        if (early()) return;
        if (app.pristine()) { app.view.fit(app.vw, app.vh, doc.w, doc.h, 1); app.requestRender(); return; }
        if (app.swept()) app.restart(); else app.sweep();
        this.refreshLayers();
      });
      // guides: the two middle lines, then squares, then none
      const grid = btn(I.pic('grid'));
      if (app.guides) grid.classList.add('on');
      // at once: only the button's own glow changes, the list is not built again
      onTap(grid, () => { if (early()) return; app.setGuides((app.guides + 1) % 3); grid.classList.toggle('on', !!app.guides); });
      // the glossy square in the colour in hand fills the background with it
      const fill = btn(I.tpic('bgfill'));
      onTap(fill, () => {
        if (early()) return;
        const before = doc.bgColor, after = hex(app.color);
        const apply = (c: string) => { doc.bgColor = c; doc.emit('layers'); this.refreshLayers(); };
        apply(after);
        app.history.push({ bytes: 0, undo: () => apply(before), redo: () => apply(after) });
      });
      m.append(broom, eye, grid, fill);
      tintAll(m, app.color, true);
      return m;
    }
    const fill = btn(I.iconFill(this.app.color));
    onTap(fill, () => {
      const before = doc.bgColor, after = hex(this.app.color);
      const apply = (c: string) => { doc.bgColor = c; doc.emit('layers'); this.refreshLayers(); };
      apply(after);
      this.app.history.push({ bytes: 0, undo: () => apply(before), redo: () => apply(after) });
    });
    m.append(eye, fill);
    return m;
  }

  // ---- layer operations (all undoable)
  private push(c: Cmd) { this.app.history.push(c); }
  addLayer() {
    const app = this.app, doc = app.doc;
    app.commitFloat(); app.endResize();
    const l = doc.newLayer(doc.active + 1);
    if (!l) { this.plusBtn.classList.remove('flash'); void this.plusBtn.offsetWidth; this.plusBtn.classList.add('flash'); return; }
    const i = doc.indexOf(l);
    this.push({ bytes: 0, undo: () => { doc.layers.splice(doc.indexOf(l), 1); doc.active = Math.min(i - 1, doc.layers.length - 1); doc.emit('layers'); }, redo: () => { doc.layers.splice(i, 0, l); doc.active = i; doc.emit('layers'); } });
    this.menuFor = null;
    doc.emit('layers'); this.refreshLayers();
  }
  private duplicate(src: Layer) {
    this.app.commitFloat();
    const doc = this.app.doc;
    const i = doc.indexOf(src);
    const l = doc.newLayer(i + 1);
    if (!l) return;
    l.ctx.drawImage(src.canvas, 0, 0); l.opacity = src.opacity; l.touch();
    if (src.text) { l.text = { ...src.text }; if (src.drawnAt === src.version) l.drawnAt = l.version; }
    if (src.obj && src.drawnAt === src.version) { l.obj = { src: src.obj.src, m: src.obj.m.translate(24 / this.app.view.s / src.obj.m.a, 24 / this.app.view.s / src.obj.m.d) }; renderObj(l); }
    l.kind = src.kind; if (src.name) l.name = src.name;
    if (src.media) {
      const sm = src.media;
      createMedia(sm.kind, sm.blob).then((m) => { m.m = sm.m.translate(24 / this.app.view.s / sm.m.a, 24 / this.app.view.s / sm.m.d); m.w = sm.w; m.h = sm.h; m.peaks = sm.peaks; m.color = sm.color; if (sm.q) { const o = 24 / this.app.view.s; m.q = sm.q.map((p) => ({ x: p.x + o, y: p.y + o })); } l.media = m; renderMedia(l); doc.emit('pixels'); });
    }
    this.push({ bytes: 0, undo: () => { doc.layers.splice(doc.indexOf(l), 1); doc.active = i; doc.emit('layers'); }, redo: () => { doc.layers.splice(i + 1, 0, l); doc.active = i + 1; doc.emit('layers'); } });
    this.menuFor = null;
    doc.emit('layers'); this.refreshLayers();
  }
  /** Delete from outside the list (the text's own frame). */
  removeLayer(l: Layer) { this.deleteLayer(l); }
  private deleteLayer(l: Layer) {
    this.app.commitFloat();
    const doc = this.app.doc;
    const i = doc.indexOf(l);
    l.media?.el.pause();
    if (this.app.waveFor === l) this.app.waveFor = null;
    doc.layers.splice(i, 1);
    const added = doc.layers.length ? null : doc.newLayer(0);
    doc.active = Math.min(i, doc.layers.length - 1);
    this.push({
      bytes: 0,
      undo: () => { if (added) doc.layers.splice(doc.indexOf(added), 1); doc.layers.splice(i, 0, l); doc.active = i; doc.emit('layers'); },
      redo: () => { l.media?.el.pause(); doc.layers.splice(doc.indexOf(l), 1); if (added) doc.layers.push(added); doc.active = Math.min(i, doc.layers.length - 1); doc.emit('layers'); },
    });
    this.menuFor = null;
    doc.emit('layers'); this.refreshLayers();
  }
  private moveLayer(from: number, to: number) {
    const doc = this.app.doc;
    const mv = (a: number, b: number) => { const [l] = doc.layers.splice(a, 1); doc.layers.splice(b, 0, l); doc.active = b; doc.emit('layers'); };
    mv(from, to);
    this.push({ bytes: 0, undo: () => mv(to, from), redo: () => mv(from, to) });
    this.refreshLayers();
  }

  // ---------------------------------------------------------------- export (four-finger tap / Ctrl+S)
  private buildExport() {
    const p = this.exp; p.id = 'export';
    this.scrim.id = 'scrim';
    onTap(this.scrim, () => this.closePanels());
    // on a phone the finished file is offered two ways: kept on the device, or sent to another app
    const choice = el('div', 'expchoice');
    const offer = (f: File) => {
      const save = btn(I.pic('s-save')), share = btn(I.pic('s-share'));
      save.onclick = () => { saveToDevice(f); this.closePanels(); this.app.flashIcon('s-save'); };
      share.onclick = async () => { await deliver(f); this.closePanels(); };
      choice.replaceChildren(save, share);
      p.classList.add('choose');
    };
    const run = (b: HTMLButtonElement, make: () => Promise<File>) => async () => {
      if (b.classList.contains('busy')) return;
      b.classList.add('busy');
      try {
        const f = await make();
        if (canShareFile(f)) offer(f);
        else { saveToDevice(f); this.closePanels(); }
      } catch (e) { console.error(e); }
      b.classList.remove('busy');
    };
    const doc = () => this.app.doc;
    // from the right: a film of the screen (a lesson), PDF, layered PSD, picture (JPG; held: PNG)
    const mp4Pic = I.pic('s-mp4'), pdfPic = I.pic('s-pdf'), psdPic = I.pic('s-psd'), jpgPic = I.pic('s-jpg');
    const mp4 = btn(mp4Pic), pdf = btn(pdfPic), psd = btn(psdPic), jpg = btn(jpgPic);
    onTap(mp4, () => { this.closePanels(); import('./recorder').then((r) => r.openRecorder(this.app)); });
    onTap(pdf, run(pdf, () => makePdf(doc())));
    onTap(psd, run(psd, () => makePsd(doc())));
    onTap(jpg, run(jpg, () => makeJpg(doc())), run(jpg, () => makePng(doc())));
    p.append(mp4, pdf, psd, jpg, choice);
    p.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.root.append(this.scrim, p);
  }
  openExport() {
    this.app.commitFloat();
    this.closePanels();
    this.scrim.classList.add('open');
    this.exp.classList.remove('choose');
    this.exp.classList.add('open');
  }
}
