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

export function insertTable(app: App) {
  const box = document.createElement('div'); box.className = 'tbl';
  const grid = document.createElement('table'); grid.dir = 'rtl';
  let rows = 3, cols = 3;
  const cell = () => { const td = document.createElement('td'); const i = document.createElement('input'); i.dir = 'auto'; td.append(i); return td; };
  const build = () => {
    while (grid.rows.length < rows) { const tr = grid.insertRow(); for (let c = 0; c < cols; c++) tr.append(cell()); }
    for (const tr of [...grid.rows]) while (tr.cells.length < cols) tr.append(cell());
  };
  build();
  const tools = document.createElement('div'); tools.className = 'tools2';
  const addR = document.createElement('button'); addR.className = 'ib'; addR.type = 'button'; addR.innerHTML = I.iconAddRow(false);
  const addC = document.createElement('button'); addC.className = 'ib'; addC.type = 'button'; addC.innerHTML = I.iconAddRow(true);
  addR.addEventListener('click', () => { rows = Math.min(30, rows + 1); build(); });
  addC.addEventListener('click', () => { cols = Math.min(12, cols + 1); build(); });
  tools.append(addR, addC);
  const scroller = document.createElement('div'); scroller.className = 'tscroll'; scroller.append(grid);
  box.append(scroller, tools);
  editor('table', box, async () => {
    const data = [...grid.rows].map((tr) => [...tr.cells].map((td) => (td.firstChild as HTMLInputElement).value.trim()));
    const fs = Math.round(24 / app.view.s);
    const all = data.flat().join(' ');
    await fontReady(fs, all);
    const m = makeCanvas(4, 4), mg = ctx2d(m);
    const pad = fs * 0.7, rh = fs * 2;
    const widths = Array.from({ length: cols }, (_, c) => Math.max(fs * 3.2, ...data.map((r, ri) => { mg.font = `${ri ? 400 : 700} ${fs}px ${FONT}`; return mg.measureText(r[c] || '').width + pad * 2; })));
    const W = widths.reduce((a, b) => a + b, 0), H = rh * rows, lw = Math.max(1, fs * 0.07);
    const c = makeCanvas(Math.ceil(W + lw * 2), Math.ceil(H + lw * 2)), g = ctx2d(c);
    g.translate(lw, lw);
    const col: RGB = app.color;
    const rtl = hasRtl(all) || !all.trim() || true; // Arabic first: columns run from the right, as typed
    const xs: number[] = []; let acc = 0;
    for (let i = 0; i < cols; i++) { xs.push(rtl ? W - acc - widths[i] : acc); acc += widths[i]; }
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
    g.fillStyle = rgbStr(shade(col, 0.82)); g.fillRect(0, 0, W, rh);
    g.strokeStyle = rgbStr(col); g.lineWidth = lw;
    for (let r = 1; r < rows; r++) { g.beginPath(); g.moveTo(0, r * rh); g.lineTo(W, r * rh); g.stroke(); }
    for (let i = 1; i < cols; i++) { const x = rtl ? W - widths.slice(0, i).reduce((a, b) => a + b, 0) : widths.slice(0, i).reduce((a, b) => a + b, 0); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    g.lineWidth = lw * 1.6; g.strokeRect(0, 0, W, H);
    g.textBaseline = 'middle'; g.fillStyle = rgbStr(shade(col, -0.2));
    data.forEach((r, ri) => r.forEach((t, ci) => {
      if (!t) return;
      g.font = `${ri ? 400 : 700} ${fs}px ${FONT}`;
      const rt = hasRtl(t);
      g.direction = rt ? 'rtl' : 'ltr'; g.textAlign = rt ? 'right' : 'left';
      g.fillText(t, rt ? xs[ci] + widths[ci] - pad : xs[ci] + pad, ri * rh + rh / 2);
    }));
    app_ = app; placeImage(app, c, c.width, c.height, 0.8, 'table');
  });
  setTimeout(() => (grid.rows[0].cells[0].firstChild as HTMLInputElement).focus(), 30);
}
