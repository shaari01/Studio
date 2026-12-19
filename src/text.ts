// Studio text: typed straight onto the paper in a clear frame, in the colour in hand, with a strip of design
// fonts under it that each preview the words being typed. The text stays editable on its own layer:
// select it and tap T again to change its words or font; pick a colour while it is selected to recolour it.
import type { App } from './app';
import { Layer } from './doc';
import { RGB, rgbStr, makeCanvas, ctx2d, uiScale } from './util';
import * as I from './icons';

export interface TextSpec {
  s: string;
  font: number;          // index into FONTS
  color: RGB;
  fs: number;            // font size in document px
  m: number[];           // local → document (a, b, c, d, e, f)
  align?: 'right' | 'center' | 'left';
  /** mirrored: 0 as typed, 1 left-right, 2 upside down, 3 both */
  flip?: number;
}

/** Arabic and Latin, geometric and flowing. `ar` marks the fonts that carry Arabic letters. */
export const FONTS: { css: string; w: number; ar: boolean }[] = [
  { css: '"IBM Plex Sans Arabic"', w: 400, ar: true },
  { css: '"Tajawal"', w: 800, ar: true },
  { css: '"Reem Kufi"', w: 700, ar: true },
  { css: '"El Messiri"', w: 700, ar: true },
  { css: '"Amiri"', w: 400, ar: true },
  { css: '"Aref Ruqaa"', w: 700, ar: true },
  { css: '"Marhey"', w: 700, ar: true },
  { css: '"Lalezar"', w: 400, ar: true },
  { css: '"Playfair Display"', w: 700, ar: false },
  { css: '"Cinzel"', w: 700, ar: false },
  { css: '"Montserrat"', w: 800, ar: false },
  { css: '"Bebas Neue"', w: 400, ar: false },
  { css: '"Great Vibes"', w: 400, ar: false },
  { css: '"Dancing Script"', w: 700, ar: false },
  { css: '"Pacifico"', w: 400, ar: false },
];
const fontOf = (i: number, px: number) => { const f = FONTS[i] ?? FONTS[0]; return `${f.w} ${px}px ${f.css}, "IBM Plex Sans Arabic", system-ui, sans-serif`; };
export const hasRtl = (s: string) => /[֐-ࣿיִ-ﻼ]/.test(s);

let cssAdded = false;
/** The font files come with the first use of the text tool (they are not part of every update). */
export function loadFonts() {
  if (cssAdded) return;
  cssAdded = true;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'fonts/fonts.css';
  document.head.append(l);
}
async function ready(i: number, text: string) {
  try { await document.fonts.load(fontOf(i, 40), text || 'أب Ab'); } catch { /* falls back */ }
}

const LH = 1.35;
function measure(spec: TextSpec) {
  const g = ctx2d(makeCanvas(4, 4)); g.font = fontOf(spec.font, spec.fs);
  const lines = spec.s.split('\n');
  const pd = Math.ceil(spec.fs * 0.2);
  const W = Math.ceil(Math.max(1, ...lines.map((x) => g.measureText(x).width))) + pd * 2;
  return { lines, pd, W, H: Math.ceil(spec.fs * LH * lines.length) };
}

/** The text's own box (before its place on the paper): width and height in document px. */
export function textSize(spec: TextSpec) { const { W, H } = measure(spec); return { w: W, h: H }; }

/** Draw the words with `base` (the screen, or the layer) under their own place. */
export function paintText(g: CanvasRenderingContext2D, spec: TextSpec, base: DOMMatrix) {
  const { lines, pd, W } = measure(spec);
  g.save();
  const M = base.multiply(new DOMMatrix(spec.m)), f = spec.flip ?? 0;
  // mirrored in its own box, so it stays where it was
  if (f & 1) M.translateSelf(W, 0).scaleSelf(-1, 1);
  if (f & 2) M.translateSelf(0, measure(spec).H).scaleSelf(1, -1);
  g.setTransform(M);
  g.font = fontOf(spec.font, spec.fs); g.fillStyle = rgbStr(spec.color); g.textBaseline = 'middle';
  const rtl = hasRtl(spec.s), al = spec.align ?? (rtl ? 'right' : 'left');
  g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = al;
  const x = al === 'right' ? W - pd : al === 'center' ? W / 2 : pd;
  lines.forEach((s, i) => g.fillText(s, x, spec.fs * LH * (i + 0.5)));
  g.restore();
}

/** Draw the text into its layer, from its words, font, colour and place. */
export function renderText(l: Layer) {
  const g = l.ctx;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, l.canvas.width, l.canvas.height); g.restore();
  paintText(g, l.text!, new DOMMatrix());
  l.touch();
  l.drawnAt = l.version;
}
export async function renderTextWhenReady(l: Layer) {
  if (!l.text) return;
  loadFonts();
  await ready(l.text.font, l.text.s);
  renderText(l);
}

const el = (tag: string, cls = '') => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };

/**
 * Open the text box on the paper. With `layer` (a text layer that is selected), its words and font are edited;
 * otherwise a new text is placed on its own layer.
 */
export function editText(app: App, layer: Layer | null) {
  loadFonts();
  const old = layer?.text;
  let font = old?.font ?? 0;
  const color = old?.color ?? { ...app.color };
  // the words' size on the screen; the editor sits in the interface, drawn K times larger on a tablet, so it is
  // given that size divided by K and shows the words exactly as they will stand on the paper
  const K = uiScale.k;
  const fsScreen = old ? old.fs * app.view.s * Math.hypot(old.m[0], old.m[1]) : 34 * K, fsUi = fsScreen / K;

  const ui = document.getElementById('ui')!;
  const scrim = el('div', 'tscrim');
  const wrap = el('div', 'textedit');
  const box = el('div', 'tbox');
  const ta = el('textarea') as HTMLTextAreaElement;
  ta.dir = 'auto'; ta.rows = 1; ta.value = old?.s ?? ''; ta.spellcheck = false;
  ta.style.color = rgbStr(color); ta.style.fontSize = fsUi + 'px';
  box.append(ta);
  const bar = el('div', 'tbar');
  const yes = el('button', 'ib'); yes.innerHTML = I.iconCheck();
  const no = el('button', 'ib'); no.innerHTML = I.iconClose();
  // the lines to the right, the middle or the left
  let align = old?.align ?? (hasRtl(old?.s ?? 'ب') ? 'right' : 'left');
  const alignBtns = (['right', 'center', 'left'] as const).map((a) => {
    const b = el('button', 'ib al'); (b as HTMLButtonElement).type = 'button';
    const ws = [20, 14, 17];
    b.innerHTML = `<svg viewBox="0 0 28 28">${[7, 12, 17, 22].map((y, i) => { const w = ws[i % 3], x = a === 'right' ? 24 - w : a === 'center' ? 14 - w / 2 : 4; return `<rect x="${x}" y="${y - 1.2}" width="${w}" height="2.4" rx="1.2"/>`; }).join('')}</svg>`;
    b.addEventListener('click', () => { align = a; ta.style.textAlign = a; alignBtns.forEach((x) => x.classList.toggle('on', x === b)); ta.focus(); });
    return b;
  });
  ta.style.textAlign = align;
  alignBtns.forEach((x, i) => x.classList.toggle('on', ['right', 'center', 'left'][i] === align));
  bar.append(no, ...alignBtns, yes);
  const strip = el('div', 'fontstrip');
  wrap.append(bar, box, strip);
  ui.append(scrim, wrap);
  // editing a text: the box opens where the words are and they are hidden meanwhile, so nothing shows twice;
  // only when that place would sit under the keyboard does the box stay near the top
  let hid = false;
  if (layer && old) {
    const p = app.view.toScreen(old.m[4], old.m[5]);
    wrap.style.top = Math.max(8, Math.min(innerHeight * 0.32, p.y) / K - 52) + 'px';
    layer.visible = false; hid = true; app.requestRender();
  }
  for (const e of [wrap, scrim]) e.addEventListener('pointerdown', (ev) => ev.stopPropagation());

  const fit = () => {
    ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px';
    const g = ctx2d(makeCanvas(4, 4)); g.font = fontOf(font, fsScreen);
    const w = Math.max(...(ta.value || 'أبجد').split('\n').map((x) => g.measureText(x).width)) + fsScreen * 0.8;
    ta.style.width = Math.min(innerWidth / K - 40, Math.max(120, w / K)) + 'px';
  };
  const setFont = (i: number) => {
    font = i;
    ta.style.font = fontOf(i, fsUi);
    strip.querySelectorAll('button').forEach((b, j) => b.classList.toggle('sel', j === i));
    ready(i, ta.value).then(fit);
    fit();
  };
  // each font shows the beginning of the words being typed
  const sample = () => {
    const t = ta.value.trim().split('\n')[0].slice(0, 14);
    return t || 'خط Font';
  };
  FONTS.forEach((f, i) => {
    const b = el('button', 'fs') as HTMLButtonElement; b.type = 'button';
    b.style.font = fontOf(i, 16); b.style.color = rgbStr(color);
    b.dir = 'auto';
    b.addEventListener('click', () => { setFont(i); ta.focus(); });
    strip.append(b);
  });
  const refreshSamples = () => { const t = sample(); strip.querySelectorAll('button').forEach((b) => { if (b.textContent !== t) b.textContent = t; }); };
  ta.addEventListener('input', () => { refreshSamples(); fit(); });
  refreshSamples(); setFont(font);
  // fonts arrive a little after the strip shows: measure again once they have
  document.fonts?.ready.then(fit);

  const close = () => { wrap.remove(); scrim.remove(); if (hid && layer) { layer.visible = true; hid = false; app.requestRender(); } };
  no.addEventListener('click', close);
  // the click a phone sends after the tap that opened the editor must not close it at once
  const opened = performance.now();
  scrim.addEventListener('click', () => { if (performance.now() - opened > 400) close(); });
  yes.addEventListener('click', async () => {
    const s = ta.value.replace(/\s+$/, '');
    const r = box.getBoundingClientRect(), tr = ta.getBoundingClientRect();
    close();
    if (!s.trim()) return;
    await ready(font, s);
    const k = 1 / app.view.s;
    if (layer && old) {
      // same place, new words or font: the frame's moving and scaling is kept first, then the words change
      app.commitFloat();
      const cur = layer.text ?? old;
      const before = { ...cur }, after: TextSpec = { ...cur, s, font, align };
      const set = (x: TextSpec) => { layer.text = x; renderText(layer); app.doc.emit('pixels'); };
      set(after);
      app.history.push({ bytes: 0, undo: () => set(before), redo: () => set(after) });
      app.startFloat(app.doc.indexOf(layer));
      return;
    }
    // where the words were typed on the screen is where they land on the paper
    const p = app.view.toDoc(tr.left || r.left, tr.top || r.top);
    const spec: TextSpec = { s, font, color, fs: fsScreen * k, m: [1, 0, 0, 1, p.x, p.y], align };
    const ins = await import('./inserts');
    ins.placeTextLayer(app, spec);
  });
  setTimeout(() => ta.focus(), 30);
}
