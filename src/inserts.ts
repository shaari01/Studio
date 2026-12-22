// Studio "+" menu: each inserted element goes on its own new layer and is selected for moving and scaling.
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import type { App } from './app';
import { Layer } from './doc';
import { createMedia, renderMedia, loadPeaks, Media, MediaKind, isAnimated } from './media';
import { rgbStr, makeCanvas, ctx2d, RGB, shade } from './util';
import * as I from './icons';
import { editText, renderText, TextSpec } from './text';
import { makeObj, renderObj } from './free';

const FONT = '"IBM Plex Sans Arabic", system-ui, sans-serif';
const hasRtl = (s: string) => /[֐-ࣿיִ-ﻼ]/.test(s);

// ---------------------------------------------------------------- placing a new layer
function addLayer(app: App, fill: (l: Layer) => void, select = true): Layer | null {
  // pictures, text, notes, tables and PDFs go onto the layer in hand; only video and sound get their own
  if (select) return app.placeOnLayer(fill);
  const doc = app.doc;
  app.commitFloat(); app.endResize();
  const l = doc.newLayer(doc.active + 1);
  if (!l) { app.ui.flashPlus(); return null; }
  fill(l); if (l.drawnAt !== l.version) l.touch();
  const i = doc.indexOf(l);
  app.history.push({
    bytes: doc.layerBytes(),
    undo: () => { l.media?.el.pause(); doc.layers.splice(doc.indexOf(l), 1); doc.active = Math.min(i - 1, doc.layers.length - 1); doc.emit('layers'); },
    redo: () => { doc.layers.splice(i, 0, l); doc.active = i; doc.emit('layers'); },
  });
  doc.emit('layers');
  app.ui.refreshLayers();
  if (select) app.startFloat(doc.indexOf(l));
  return l;
}

/** Centre of the visible part of the paper, and how many document px make one screen px. */
function viewSpot(app: App) {
  const c = app.view.toDoc(app.vw / 2, app.vh / 2);
  const x = Math.min(app.doc.w, Math.max(0, c.x)), y = Math.min(app.doc.h, Math.max(0, c.y));
  return { x, y, k: 1 / app.view.s };
}

/** Draw a canvas-sized picture centred in view, fitted to `frac` of the visible area. */
function placeImage(app: App, src: CanvasImageSource, w: number, h: number, ...rest: (number | string)[]) {
  const frac = (rest.find((x) => typeof x === 'number') as number | undefined) ?? 0.7, kind = rest.find((x) => typeof x === 'string') as string | undefined;
  const { x, y, k } = viewSpot(app);
  const maxW = Math.min(app.vw * frac * k, app.doc.w * 0.98), maxH = Math.min(app.vh * frac * k, app.doc.h * 0.98);
  const s = Math.min(1, maxW / w, maxH / h);
  const W = w * s, H = h * s;
  const l = addLayer(app, (l) => {
    // kept whole with its place: it can be set beside the paper to draw from, and settles into the layer
    // in hand only when let go on the paper
    l.obj = makeObj(src, w, h, x - W / 2, y - H / 2, W, H);
    renderObj(l);
    if (kind) l.kind = kind;
  });
  app.ui.refreshLayers();
  return l;
}

// ---------------------------------------------------------------- shapes
/** A straight line across or down the view, as thick as the pencil. */
export function insertLine(app: App, dir: 'h' | 'v') {
  const { x, y, k } = viewSpot(app);
  const L = (dir === 'h' ? app.vw : app.vh) * 0.6 * k, t = Math.max(1, app.tools.brush.size);
  const col = rgbStr(app.color);
  addLayer(app, (l) => {
    const g = l.ctx;
    g.fillStyle = col;
    if (dir === 'h') g.fillRect(x - L / 2, y - t / 2, L, t); else g.fillRect(x - t / 2, y - L / 2, t, L);
  });
}

export function insertShape(app: App, kind: 'square' | 'circle' | 'triangle') {
  const { x, y, k } = viewSpot(app);
  const S = Math.min(app.vw, app.vh) * 0.38 * k;
  const col = rgbStr(app.color);
  addLayer(app, (l) => {
    const g = l.ctx;
    g.fillStyle = col;
    g.beginPath();
    if (kind === 'square') g.rect(x - S / 2, y - S / 2, S, S);
    else if (kind === 'circle') g.arc(x, y, S / 2, 0, Math.PI * 2);
    else { const h = (S * Math.sqrt(3)) / 2; g.moveTo(x, y - h / 2); g.lineTo(x + S / 2, y + h / 2); g.lineTo(x - S / 2, y + h / 2); g.closePath(); }
    g.fill();
  });
}

// ---------------------------------------------------------------- files from the device
function pick(accept: string, capture?: string): Promise<File | null> {
  return new Promise((res) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept;
    if (capture) inp.setAttribute('capture', capture);
    inp.style.display = 'none';
    document.body.append(inp);
    let done = false;
    const finish = (f: File | null) => { if (done) return; done = true; inp.remove(); res(f); };
    inp.addEventListener('change', () => finish(inp.files?.[0] ?? null));
    inp.addEventListener('cancel', () => finish(null));
    inp.click();
  });
}

const mark = (l: Layer | null | undefined, kind: string) => { if (l) { l.kind = kind; app_?.ui.refreshLayers(); } };
let app_: App | null = null;

/** Bring a file from the device; when it cannot be opened, say so instead of doing nothing. */
async function placeFile(app: App, f: File) {
  try { await placeFileInner(app, f); }
  catch (e: any) {
    console.warn('file not placed', e);
    // the reason in a word, so a failure on a phone can be told apart (memory, an unknown kind of file…)
    const why = String(e?.message || e?.name || '').slice(0, 60);
    app.ui.note((f.name || '') + ' ' + why);
  }
}
async function placeFileInner(app: App, f: File) {
  app_ = app;
  const name = f.name.toLowerCase();
  if (f.type.startsWith('video/')) return placeMedia(app, 'video', f);
  if (f.type.startsWith('audio/')) return placeMedia(app, 'audio', f);
  if (f.type === 'application/pdf' || name.endsWith('.pdf')) return placePdf(app, f);
  if (name.endsWith('.psd') || f.type === 'image/vnd.adobe.photoshop' || await isPsd(f)) {
    if (await openPsdLayers(app, f)) return;
    const c = await readPsd(f);
    if (!c) throw new Error('psd');
    if (c) { placeImage(app, c, c.width, c.height, 'image'); c.width = c.height = 1; }
    return;
  }
  // a GIF, WebP or PNG that moves keeps moving, on its own layer (and stands still if it cannot be read as moving)
  if (await isAnimated(f).catch(() => false)) { if (await placeMedia(app, 'anim', f)) return; }
  // a phone photo (12 megapixels and more) is read straight at a working size: reading it whole first is what
  // ran an older phone out of memory, so photos from the gallery would not come in
  const url = URL.createObjectURL(f);
  let bmp: ImageBitmap | HTMLCanvasElement | HTMLImageElement;
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('decode')); i.src = url; });
    const W0 = img.naturalWidth || 512, H0 = img.naturalHeight || 512, k = Math.min(1, 2048 / Math.max(W0, H0));
    const W1 = Math.max(1, Math.round(W0 * k)), H1 = Math.max(1, Math.round(H0 * k));
    try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image', resizeWidth: W1, resizeHeight: H1, resizeQuality: 'high' } as ImageBitmapOptions); }
    catch {
      // SVG and the like: drawn from the <img> itself
      const c = makeCanvas(W1, H1), g = ctx2d(c);
      if (!g) throw new Error('memory');
      g.drawImage(img, 0, 0, W1, H1); bmp = c;
    }
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  const w = bmp.width, h = bmp.height;
  placeImage(app, bmp, w, h, 'image');
  if ('close' in bmp) bmp.close(); else if (bmp instanceof HTMLCanvasElement) bmp.width = bmp.height = 1;
}

const isPsd = async (f: Blob) => { try { return new DataView(await f.slice(0, 4).arrayBuffer()).getUint32(0) === 0x38425053; } catch { return false; } };

/**
 * A layered PSD (one saved from here, or from Photoshop and the like) comes back as layers: each on its own,
 * with its name, opacity, visibility and lock, placed above the layer in hand. A canvas of another size is fitted
 * in, centred. A plain one-colour Background becomes the paper colour. Undone in one step.
 */
async function openPsdLayers(app: App, f: File): Promise<boolean> {
  const { readPsd: agRead } = await import('ag-psd');
  let psd: any;
  try { psd = agRead(await f.arrayBuffer(), { skipThumbnail: true, skipCompositeImageData: true } as any); } catch (e) { console.warn(e); return false; }
  const flat: any[] = [];
  const walk = (list: any[] | undefined, hidden: boolean) => {
    for (const c of list ?? []) {
      if (c.children) walk(c.children, hidden || !!c.hidden);
      else if (c.canvas && c.canvas.width && c.canvas.height) flat.push({ c, hidden: hidden || !!c.hidden });
    }
  };
  walk(psd.children, false);
  if (!flat.length) return false;
  const doc = app.doc;
  app.commitFloat();
  // a one-colour Background (as this app writes it) is the paper, not a layer
  const first = flat[0].c;
  let bg: { color: string; visible: boolean } | null = null;
  if (/^background$/i.test(first.name || '') && first.canvas.width === psd.width && first.canvas.height === psd.height) {
    const g = ctx2d(first.canvas), W = psd.width, H = psd.height;
    const px = [[1, 1], [W - 2, 1], [W >> 1, H >> 1], [1, H - 2], [W - 2, H - 2]].map(([x, y]) => g.getImageData(x, y, 1, 1).data);
    if (px.every((d) => d[0] === px[0][0] && d[1] === px[0][1] && d[2] === px[0][2] && d[3] === 255)) {
      bg = { color: '#' + [px[0][0], px[0][1], px[0][2]].map((v) => v.toString(16).padStart(2, '0')).join(''), visible: !flat[0].hidden };
      flat.shift();
    }
  }
  const k = Math.min(doc.w / psd.width, doc.h / psd.height), ox = (doc.w - psd.width * k) / 2, oy = (doc.h - psd.height * k) / 2;
  const added: Layer[] = [];
  let at = doc.active + 1;
  for (const { c, hidden } of flat) {
    const l = doc.newLayer(at);
    if (!l) break; // the device has no room for more layers
    at++;
    l.ctx.imageSmoothingQuality = 'high';
    l.ctx.drawImage(c.canvas, ox + (c.left ?? 0) * k, oy + (c.top ?? 0) * k, c.canvas.width * k, c.canvas.height * k);
    l.opacity = c.opacity ?? 1; l.visible = !hidden; l.locked = !!c.transparencyProtected;
    if (c.name && !/^(Layer|Background) ?\d*$/i.test(c.name)) l.name = c.name;
    l.touch();
    c.canvas.width = c.canvas.height = 1;
    added.push(l);
  }
  const bg0 = { color: doc.bgColor, visible: doc.bgVisible };
  if (bg) { doc.bgColor = bg.color; doc.bgVisible = bg.visible; }
  if (!added.length && !bg) return false;
  const idx = added.map((l) => doc.indexOf(l));
  app.history.push({
    bytes: added.length * doc.w * doc.h * 4,
    undo: () => { for (const l of added) { const i = doc.indexOf(l); if (i >= 0) doc.layers.splice(i, 1); } doc.active = Math.min(doc.active, doc.layers.length - 1); if (bg) { doc.bgColor = bg0.color; doc.bgVisible = bg0.visible; } doc.emit('layers'); doc.emit('pixels'); },
    redo: () => { added.forEach((l, j) => doc.layers.splice(idx[j], 0, l)); if (bg) { doc.bgColor = bg.color; doc.bgVisible = bg.visible; } doc.emit('layers'); doc.emit('pixels'); },
  });
  if (added.length) doc.active = doc.indexOf(added[added.length - 1]);
  doc.emit('layers'); doc.emit('pixels');
  app.ui.refreshLayers(); app.requestRender();
  return true;
}

/** The flattened picture Photoshop keeps at the end of a PSD (8-bit RGB or grey, raw or RLE). */
async function readPsd(f: Blob): Promise<HTMLCanvasElement | null> {
  try {
    const b = new DataView(await f.arrayBuffer()), u8 = new Uint8Array(b.buffer);
    if (b.getUint32(0) !== 0x38425053) return null;
    const ch = b.getUint16(12), H = b.getUint32(14), W = b.getUint32(18), depth = b.getUint16(22), mode = b.getUint16(24);
    if (depth !== 8 || (mode !== 3 && mode !== 1)) return null;
    let o = 26;
    o += 4 + b.getUint32(o); // colour mode data
    o += 4 + b.getUint32(o); // image resources
    o += 4 + b.getUint32(o); // layers and masks
    const comp = b.getUint16(o); o += 2;
    const n = W * H, planes: Uint8Array[] = [];
    if (comp === 0) for (let c = 0; c < ch; c++) { planes.push(u8.subarray(o, o + n)); o += n; }
    else if (comp === 1) {
      const counts: number[] = [];
      for (let i = 0; i < ch * H; i++) { counts.push(b.getUint16(o)); o += 2; }
      for (let c = 0; c < ch; c++) {
        const p = new Uint8Array(n);
        for (let y = 0; y < H; y++) {
          let q = y * W; const end = o + counts[c * H + y];
          while (o < end) {
            const k = b.getInt8(o++);
            if (k >= 0) { p.set(u8.subarray(o, o + k + 1), q); q += k + 1; o += k + 1; }
            else if (k !== -128) { p.fill(u8[o], q, q + 1 - k); q += 1 - k; o++; }
          }
        }
        planes.push(p);
      }
    } else return null;
    const c = makeCanvas(W, H), g = ctx2d(c), img = g.createImageData(W, H), d = img.data;
    const grey = mode === 1, hasA = grey ? ch > 1 : ch > 3;
    for (let i = 0; i < n; i++) {
      const j = i * 4;
      d[j] = planes[0][i]; d[j + 1] = planes[grey ? 0 : 1][i]; d[j + 2] = planes[grey ? 0 : 2][i];
      d[j + 3] = hasA ? planes[grey ? 1 : 3][i] : 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  } catch { return null; }
}

/** Photos and videos from the device's own photo picker. */
/** A layered file (PSD) from the device's files, opened back as layers. */
export async function insertPsd(app: App) { const f = await pick('.psd,image/vnd.adobe.photoshop,image/x-photoshop,application/x-photoshop,application/photoshop,application/octet-stream'); if (f) await placeFile(app, f); }
export async function insertPhoto(app: App) { const f = await pick('image/*,video/*,.psd,.svg'); if (f) await placeFile(app, f); }
export async function insertCamera(app: App) { const f = await pick('image/*', 'environment'); if (f) await placeFile(app, f); }
export async function insertVideo(app: App) { const f = await pick('video/*'); if (f) await placeFile(app, f); }
export async function insertAudio(app: App) { const f = await pick('audio/*'); if (f) await placeFile(app, f); }
export async function insertPdf(app: App) { const f = await pick('application/pdf,.pdf'); if (f) await placeFile(app, f); }

async function placePdf(app: App, f: File) {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
  const page = await pdf.getPage(1);
  const v1 = page.getViewport({ scale: 1 });
  // render sharp enough for the size it will take on the paper
  const target = Math.min(app.doc.w, app.doc.h) * 0.9;
  const scale = Math.min(4, Math.max(1, target / Math.min(v1.width, v1.height)));
  const vp = page.getViewport({ scale });
  const c = makeCanvas(Math.ceil(vp.width), Math.ceil(vp.height)), g = ctx2d(c);
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: g, viewport: vp } as any).promise;
  placeImage(app, c, c.width, c.height, 0.8, 'pdf');
  c.width = c.height = 1;
  pdf.destroy();
}

async function placeMedia(app: App, kind: MediaKind, f: Blob): Promise<boolean> {
  let m: Media;
  try { m = await createMedia(kind, f); } catch { if (kind !== 'anim') app.ui.note('media'); return false; }
  const { x, y, k } = viewSpot(app);
  if (kind !== 'audio') {
    const s = Math.min(1, (app.vw * 0.75 * k) / m.w, (app.vh * 0.6 * k) / m.h, (app.doc.w * 0.98) / m.w, (app.doc.h * 0.98) / m.h);
    m.m = new DOMMatrix().translateSelf(x - (m.w * s) / 2, y - (m.h * s) / 2).scaleSelf(s);
    if (kind === 'video') { m.color = { ...app.color }; m.woke = performance.now(); }
  } else {
    m.w = m.h = 64 * k;
    m.color = { ...app.color }; m.woke = performance.now();
    m.m = new DOMMatrix().translateSelf(x - m.w / 2, y - m.h / 2);
    // do not land exactly on top of another video or sound
    for (const o of app.doc.layers) if (o.media && Math.abs(o.media.m.e - m.m.e) + Math.abs(o.media.m.f - m.m.f) < m.w) m.m = m.m.translate(0, m.h * 1.4);
    loadPeaks(m).then(() => app.requestRender());
  }
  const l = addLayer(app, (l) => { l.media = m; l.kind = kind; renderMedia(l); }, false);
  return !!l;
}

// ---------------------------------------------------------------- text, note, table: glass editors
function editor(cls: string, body: HTMLElement, ok: () => void) {
  const wrap = document.createElement('div');
  wrap.className = 'editor ' + cls;
  const bar = document.createElement('div'); bar.className = 'ebar';
  const yes = document.createElement('button'); yes.className = 'ib'; yes.type = 'button'; yes.innerHTML = I.iconCheck();
  const no = document.createElement('button'); no.className = 'ib'; no.type = 'button'; no.innerHTML = I.iconClose();
  bar.append(no, yes);
  wrap.append(body, bar);
  const scrim = document.createElement('div'); scrim.className = 'escrim';
  const close = () => { wrap.remove(); scrim.remove(); };
  yes.addEventListener('click', () => { close(); ok(); });
  no.addEventListener('click', close);
  wrap.addEventListener('pointerdown', (e) => e.stopPropagation());
  scrim.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.getElementById('ui')!.append(scrim, wrap);
  return wrap;
}

function wrapLines(g: CanvasRenderingContext2D, text: string, maxW: number) {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/(\s+)/);
    let line = '';
    for (const w of words) {
      const t = line + w;
      if (line.trim() && g.measureText(t).width > maxW) { out.push(line.trimEnd()); line = w.trimStart(); }
      else line = t;
    }
    out.push(line);
  }
  return out;
}

async function fontReady(size: number, text: string) {
  try { await document.fonts.load(`400 ${size}px "IBM Plex Sans Arabic"`, text || 'ب'); await document.fonts.load(`700 ${size}px "IBM Plex Sans Arabic"`, text || 'ب'); } catch { /* fall back */ }
}

/** The T of the + menu: a new text, or — with a text layer selected — its words and font. */
export function insertText(app: App) {
  const f = app.float, l = f && f.layers.length === 1 && f.layers[0].text ? f.layers[0] : null;
  editText(app, l);
}
export function placeTextLayer(app: App, spec: TextSpec) {
  const l = addLayer(app, (x) => { x.text = spec; x.kind = 'text'; renderText(x); }, false);
  if (l) app.startFloat(app.doc.indexOf(l));
}

export function insertNote(app: App) {
  const ta = document.createElement('textarea');
  ta.dir = 'auto'; ta.rows = 5; ta.className = 'note';
  editor('note', ta, async () => {
    const text = ta.value.replace(/\s+$/, '');
    const fs = Math.round(26 / app.view.s);
    await fontReady(fs, text);
    const S = fs * 9, pad = fs * 0.9;
    const c = makeCanvas(Math.ceil(S + fs), Math.ceil(S + fs)), g = ctx2d(c);
    // paper with a soft shadow and a lifted corner
    g.save();
    g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = fs * 0.7; g.shadowOffsetY = fs * 0.25;
    const o = fs * 0.4, curl = fs * 1.4;
    const paper = () => { g.beginPath(); g.moveTo(o, o); g.lineTo(o + S, o); g.lineTo(o + S, o + S - curl); g.lineTo(o + S - curl, o + S); g.lineTo(o, o + S); g.closePath(); };
    const gr = g.createLinearGradient(0, o, 0, o + S);
    gr.addColorStop(0, '#fff7a8'); gr.addColorStop(1, '#ffe15a');
    g.fillStyle = gr; paper(); g.fill();
    g.restore();
    g.fillStyle = '#e6bd1d';
    g.beginPath(); g.moveTo(o + S, o + S - curl); g.lineTo(o + S - curl, o + S); g.lineTo(o + S - curl * 0.85, o + S - curl * 0.85); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(o, o, S, fs * 0.5);
    g.font = `400 ${fs}px ${FONT}`; g.fillStyle = '#2a2410'; g.textBaseline = 'top';
    const rtl = hasRtl(text);
    g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = rtl ? 'right' : 'left';
    const lines = wrapLines(g, text, S - pad * 2), lh = fs * 1.45;
    lines.slice(0, Math.floor((S - pad * 2) / lh)).forEach((s, i) => g.fillText(s, rtl ? o + S - pad : o + pad, o + pad + i * lh));
    app_ = app; placeImage(app, c, c.width, c.height, 0.45, 'note');
  });
  setTimeout(() => ta.focus(), 30);
}

/** A table (Studio): its cells and its settings, kept on the layer so it can be opened and changed again. */
export interface TableSpec {
  data: string[][];
  align: 'right' | 'center' | 'left';
  color: RGB;
  /** the words' colour (left out: a darker shade of the lines') */
  ink?: RGB;
  /** how solid the cells are: 1 white, 0 clear (only the lines and the words) */
  alpha: number;
  /** the words' size on the table, in its own pixels */
  px: number;
}

function tableCanvas(t: TableSpec) {
  const fs = t.px, rows = t.data.length, cols = t.data[0]?.length ?? 1;
  const m = makeCanvas(4, 4), mg = ctx2d(m);
  const pad = fs * 0.7, rh = fs * 2;
  const widths = Array.from({ length: cols }, (_, c) => Math.max(fs * 3.2, ...t.data.map((r, ri) => { mg.font = `${ri ? 400 : 700} ${fs}px ${FONT}`; return mg.measureText(r[c] || '').width + pad * 2; })));
  const W = widths.reduce((a, b) => a + b, 0), H = rh * rows, lw = Math.max(1, fs * 0.07);
  const c = makeCanvas(Math.ceil(W + lw * 2), Math.ceil(H + lw * 2)), g = ctx2d(c);
  g.translate(lw, lw);
  const col = t.color;
  // Arabic first: the columns run from the right, as typed
  const xs: number[] = []; let acc = 0;
  for (let i = 0; i < cols; i++) { xs.push(W - acc - widths[i]); acc += widths[i]; }
  g.globalAlpha = t.alpha; g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  g.fillStyle = rgbStr(shade(col, 0.82)); g.fillRect(0, 0, W, rh);
  g.globalAlpha = 1;
  g.strokeStyle = rgbStr(col); g.lineWidth = lw;
  for (let r = 1; r < rows; r++) { g.beginPath(); g.moveTo(0, r * rh); g.lineTo(W, r * rh); g.stroke(); }
  for (let i = 1; i < cols; i++) { const x = W - widths.slice(0, i).reduce((a, b) => a + b, 0); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  g.lineWidth = lw * 1.6; g.strokeRect(0, 0, W, H);
  g.textBaseline = 'middle'; g.fillStyle = rgbStr(t.ink ?? shade(col, -0.2));
  t.data.forEach((r, ri) => r.forEach((s, ci) => {
    if (!s) return;
    g.font = `${ri ? 400 : 700} ${fs}px ${FONT}`;
    const rt = hasRtl(s);
    g.direction = rt ? 'rtl' : 'ltr'; g.textAlign = t.align;
    const x = t.align === 'center' ? xs[ci] + widths[ci] / 2 : t.align === 'right' ? xs[ci] + widths[ci] - pad : xs[ci] + pad;
    g.fillText(s, x, ri * rh + rh / 2);
  }));
  return c;
}

/** Small white marks with a shadow, like the text box's: no words anywhere. */
const tsvg = (body: string) => `<svg viewBox="0 0 28 28" class="tmark">${body}</svg>`;
const T_ICONS = {
  delRow: () => I.iconAddRow(false).replace('#2fbf6a', '#e2463f').replace('M24 32.5 V39.5 M20.5 36 H27.5', 'M20 36 H28'),
  delCol: () => I.iconAddRow(true).replace('#2fbf6a', '#e2463f').replace('M24 32.5 V39.5 M20.5 36 H27.5', 'M20 36 H28'),
  align: (a: 'right' | 'center' | 'left') => tsvg([7, 12, 17, 22].map((y, i) => { const w = [20, 14, 17][i % 3], x = a === 'right' ? 24 - w : a === 'center' ? 14 - w / 2 : 4; return `<rect x="${x}" y="${y - 1.2}" width="${w}" height="2.4" rx="1.2"/>`; }).join('')),
  // how solid the cells are: a square filled to that level over a checker
  solid: (v: number) => tsvg(`<rect x="5" y="5" width="18" height="18" rx="2" fill="none" stroke="#fff" stroke-width="1.6"/><rect x="6" y="${6 + 16 * (1 - v)}" width="16" height="${16 * v}" fill="#fff"/>`),
  // the words smaller and larger: a T, small and large
  size: (big: boolean) => tsvg(big ? '<path d="M5 6 H23 V10 H16.2 V24 H11.8 V10 H5 Z"/>' : '<path d="M9 11 H19 V13.6 H15.3 V22 H12.7 V13.6 H9 Z"/>'),
};

/** The table of the + menu: every setting by its picture before it is laid, and a table selected opens again. */
export function insertTable(app: App) {
  const f = app.float, own = f && f.layers.length === 1 && f.layers[0].table && f.layers[0].obj ? f.layers[0] : null;
  const old = own?.table;
  const spec: TableSpec = old ? { ...old, data: old.data.map((r) => [...r]) } : { data: [['', '', ''], ['', '', ''], ['', '', '']], align: 'right', color: { ...app.color }, alpha: 1, px: Math.round(24 / app.view.s) };
  const box = document.createElement('div'); box.className = 'tbl';
  const grid = document.createElement('table'); grid.dir = 'rtl';
  let focusR = 0, focusC = 0;
  const read = () => { spec.data = [...grid.rows].map((tr) => [...tr.cells].map((td) => (td.firstChild as HTMLInputElement).value)); };
  const paint = () => {
    // the window shows the table as it will stand: its colour, how solid, the words' side and size
    const c = rgbStr(spec.color), head = rgbStr(shade(spec.color, 0.82)), ink = rgbStr(spec.ink ?? shade(spec.color, -0.2));
    grid.style.setProperty('--tl', c); grid.style.setProperty('--th', head); grid.style.setProperty('--ti', ink);
    grid.style.setProperty('--ta', String(spec.alpha)); grid.style.setProperty('--tf', Math.max(11, Math.min(34, spec.px * app.view.s * 0.72)) + 'px');
    grid.style.setProperty('--tal', spec.align);
  };
  const build = () => {
    grid.replaceChildren();
    spec.data.forEach((r, ri) => {
      const tr = grid.insertRow();
      r.forEach((v, ci) => {
        const td = document.createElement('td'), i = document.createElement('input');
        i.dir = 'auto'; i.value = v;
        i.addEventListener('focus', () => { focusR = ri; focusC = ci; });
        td.append(i); tr.append(td);
      });
    });
    paint();
  };
  build();
  const btn = (html: string, fn: () => void, cls = '') => { const b = document.createElement('button'); b.className = 'ib ' + cls; b.type = 'button'; b.innerHTML = html; b.addEventListener('click', fn); return b; };
  const tools = document.createElement('div'); tools.className = 'tools2';
  const rowOf = () => spec.data[0].map(() => '');
  tools.append(
    btn(I.iconAddRow(false), () => { read(); if (spec.data.length < 30) spec.data.splice(focusR + 1, 0, rowOf()); build(); }),
    btn(I.iconAddRow(true), () => { read(); if (spec.data[0].length < 12) spec.data.forEach((r) => r.splice(focusC + 1, 0, '')); build(); }),
    btn(T_ICONS.delRow(), () => { read(); if (spec.data.length > 1) { spec.data.splice(focusR, 1); focusR = Math.min(focusR, spec.data.length - 1); } build(); }),
    btn(T_ICONS.delCol(), () => { read(); if (spec.data[0].length > 1) { spec.data.forEach((r) => r.splice(focusC, 1)); focusC = Math.min(focusC, spec.data[0].length - 1); } build(); }),
  );
  const look = document.createElement('div'); look.className = 'tools2 tlook';
  const aligns = (['right', 'center', 'left'] as const).map((a) => btn(T_ICONS.align(a), () => { spec.align = a; aligns.forEach((x, i) => x.classList.toggle('on', ['right', 'center', 'left'][i] === a)); paint(); }, 'al'));
  aligns.forEach((x, i) => x.classList.toggle('on', ['right', 'center', 'left'][i] === spec.align));
  const levels = [1, 0.7, 0.4, 0];
  const solid = btn(T_ICONS.solid(spec.alpha), () => { spec.alpha = levels[(levels.indexOf(spec.alpha) + 1) % levels.length] ?? 1; solid.innerHTML = T_ICONS.solid(spec.alpha); paint(); }, 'al on');
  const smaller = btn(T_ICONS.size(false), () => { spec.px = Math.max(6, Math.round(spec.px / 1.15)); paint(); }, 'al on');
  const larger = btn(T_ICONS.size(true), () => { spec.px = Math.min(400, Math.round(spec.px * 1.15)); paint(); }, 'al on');
  look.append(...aligns, solid, smaller, larger);
  // the colours, from the palette (the one in hand, then the recent ones): the lines' colour shown by the grid of the
  // background's menu, the words' colour by a T; each tap takes the next colour
  const palette: RGB[] = [];
  for (const h of [rgbStr(app.color), ...app.recent]) {
    const tmp = makeCanvas(1, 1), tg = ctx2d(tmp); tg.fillStyle = h; tg.fillRect(0, 0, 1, 1);
    const [r, g2, b] = tg.getImageData(0, 0, 1, 1).data;
    if (!palette.some((p) => p.r === r && p.g === g2 && p.b === b)) palette.push({ r, g: g2, b });
  }
  const next = (c: RGB) => { const i = palette.findIndex((p) => p.r === c.r && p.g === c.g && p.b === c.b); return palette[(i + 1) % palette.length]; };
  const gridPic = new Image(); gridPic.src = 'ui/grid.webp';
  const lineCv = makeCanvas(84, 84);
  const drawLine = () => {
    const g = ctx2d(lineCv); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, 84, 84);
    if (!gridPic.complete || !gridPic.naturalWidth) return;
    g.drawImage(gridPic, 0, 0, 84, 84);
    // the grid in the lines' colour, its light and shade kept
    g.globalCompositeOperation = 'color'; g.fillStyle = rgbStr(spec.color); g.fillRect(0, 0, 84, 84);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(gridPic, 0, 0, 84, 84);
  };
  gridPic.onload = drawLine;
  const lineBtn = btn('', () => { spec.color = next(spec.color); drawLine(); paint(); }, 'tcol');
  lineCv.className = 'pic'; lineBtn.append(lineCv); drawLine();
  const inkSvg = () => `<svg viewBox="0 0 28 28" class="tink"><path d="M5 5 H23 V10 H16.6 V24 H11.4 V10 H5 Z" fill="${rgbStr(spec.ink ?? shade(spec.color, -0.2))}"/></svg>`;
  const inkBtn = btn(inkSvg(), () => { spec.ink = next(spec.ink ?? spec.color); inkBtn.innerHTML = inkSvg(); paint(); }, 'tcol');
  const sw = document.createElement('div'); sw.className = 'tswatch';
  sw.append(lineBtn, inkBtn);
  const scroller = document.createElement('div'); scroller.className = 'tscroll'; scroller.append(grid);
  box.append(tools, look, sw, scroller);
  editor('table', box, async () => {
    read();
    await fontReady(spec.px, spec.data.flat().join(' '));
    const c = tableCanvas(spec);
    if (own && own.obj && app.doc.indexOf(own) >= 0) {
      // the table opened again: the same place and scale, its new cells and look
      const o0 = own.obj, t0 = own.table, o1 = { src: c, m: o0.m }, t1 = { ...spec, data: spec.data.map((r) => [...r]) };
      const set = (o: typeof o0, t: TableSpec | undefined) => { own.obj = o; own.table = t; renderObj(own); app.doc.emit('pixels'); app.requestRender(); };
      app.commitFloat();
      set(o1, t1);
      app.history.push({ bytes: c.width * c.height * 4, undo: () => set(o0, t0), redo: () => set(o1, t1) });
      return;
    }
    // a layer of its own, as a text has, so it stays a table that opens again
    app_ = app;
    const { x, y, k } = viewSpot(app);
    const sc = Math.min(1, Math.min(app.vw * 0.8 * k, app.doc.w * 0.98) / c.width, Math.min(app.vh * 0.8 * k, app.doc.h * 0.98) / c.height);
    const W = c.width * sc, H = c.height * sc, t1 = { ...spec, data: spec.data.map((r) => [...r]) };
    const l = addLayer(app, (l) => { l.obj = makeObj(c, c.width, c.height, x - W / 2, y - H / 2, W, H); l.table = t1; renderObj(l); l.kind = 'table'; }, false);
    if (l) app.startFloat(app.doc.indexOf(l));
  });
  setTimeout(() => (grid.rows[0]?.cells[0]?.firstChild as HTMLInputElement | undefined)?.focus(), 30);
}
