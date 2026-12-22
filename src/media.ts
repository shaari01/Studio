// Video and sound placed on a layer (Studio). The layer's pixels are rendered from the media:
// a video shows its current frame (a tap plays and stops it, its time line shows only at a touch); a sound shows a
// speaker: full in the colour in hand with its waves before it while it plays, only its coloured rim when silent.
import type { Layer } from './doc';
import { drawQuad, inQuad, unitOf } from './warp';
import { glWarp } from './glwarp';

export type MediaKind = 'video' | 'audio' | 'anim';
export interface Media {
  kind: MediaKind;
  blob: Blob;
  el: HTMLVideoElement | HTMLAudioElement;
  url: string;
  /** local (w×h) → document */
  m: DOMMatrix;
  /** Pulled into perspective (orders v8, ch. 5): the four corners of the box on the document, read clockwise from
   *  the top left. While set, they place it (and `m` is only the nearest affine, for nothing but a fallback). */
  q?: { x: number; y: number }[];
  w: number; h: number;
  peaks?: Float32Array;
  ready: boolean;
  /** Sound and video: the colour of the play button and its waves or time line, and when a finger last touched it. */
  color?: { r: number; g: number; b: number };
  woke?: number;
  /** the button's lightness as last drawn */
  shown?: number;
  /** Moving picture (GIF, WebP, PNG): its frames and how long each stays, in ms. */
  frames?: ImageBitmap[]; durs?: number[]; total?: number; frame?: number;
}

/** A sound's speaker is clear while touched and a moment after, then fades back; a video's time line shows at a
 *  touch and fades away entirely over 3 seconds. */
export function soundAlpha(m: Media, now = performance.now()) {
  const t = now - (m.woke ?? -1e9);
  if (m.kind === 'video') return Math.max(0, 1 - t / 3000);
  if (t < 1600) return 1;
  return Math.max(0.3, 1 - ((t - 1600) / 700) * 0.7);
}
/** The size of a video's controls, from the picture. */
const vbtn = (m: Media) => Math.max(18, Math.min(m.w, m.h) * 0.11);
/** Where the finger moves through the media, in its own units: the waves beside a sound's speaker, the time line along a video's foot. */
export function scrubBox(m: Media) {
  if (m.kind === 'video') {
    const b = vbtn(m), pad = b * 0.45;
    return { x: pad, y: m.h - pad - b, w: m.w - pad * 2, h: b };
  }
  return { x: m.w * 1.12, y: m.h * 0.12, w: m.w * 3.6, h: m.h * 0.76 };
}
export const waveBox = scrubBox;

/** Is it a picture that moves? GIF, animated WebP and APNG are read from their bytes. */
export async function isAnimated(f: Blob) {
  const b = new Uint8Array(await f.slice(0, 1 << 20).arrayBuffer());
  const str = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (str(0, 3) === 'GIF') {
    // more than one image descriptor after the header
    let n = 0;
    for (let i = 13; i < b.length - 9 && n < 2; i++) if (b[i] === 0x2c && b[i - 1] === 0 ) n++;
    return n > 1 || /NETSCAPE2\.0/.test(str(0, Math.min(b.length, 4096)));
  }
  if (str(0, 4) === 'RIFF' && str(8, 4) === 'WEBP') return str(12, 4) === 'VP8X' && (b[20] & 0x02) !== 0;
  if (b[0] === 0x89 && str(1, 3) === 'PNG') { const t = str(0, Math.min(b.length, 1 << 16)); return t.includes('acTL'); }
  return false;
}

/** Keep big or long moving pictures smaller, so an older phone does not run out of memory. */
const frameScale = (W: number, H: number, n: number) => Math.min(1, 1024 / Math.max(W, H), Math.sqrt(160e6 / (W * H * 4 * Math.max(1, n))));

/** The browser's own decoder: every frame, already composed. The whole file is handed over at once, so the
 *  frame count is the real one (read from a stream it is only what has arrived so far: two frames of thirty-five). */
async function decodeNative(m: Media): Promise<boolean> {
  const ID = (window as any).ImageDecoder;
  if (!ID) return false;
  const type = m.blob.type || sniffType(new Uint8Array(await m.blob.slice(0, 16).arrayBuffer()));
  if (ID.isTypeSupported && !(await ID.isTypeSupported(type))) return false;
  const dec = new ID({ data: await m.blob.arrayBuffer(), type });
  try {
    await dec.tracks.ready;
    await dec.completed?.catch(() => undefined);
    const n = Math.min(400, dec.tracks.selectedTrack?.frameCount ?? 1);
    const frames: ImageBitmap[] = [], durs: number[] = [];
    let k = 1, W = 0, H = 0;
    for (let i = 0; i < n; i++) {
      const { image } = await dec.decode({ frameIndex: i, completeFramesOnly: true });
      if (i === 0) { W = image.displayWidth || image.codedWidth; H = image.displayHeight || image.codedHeight; k = frameScale(W, H, n); }
      frames.push(k < 1 ? await createImageBitmap(image, { resizeWidth: Math.max(1, Math.round(W * k)), resizeHeight: Math.max(1, Math.round(H * k)), resizeQuality: 'high' }) : await createImageBitmap(image));
      durs.push(gifDelay((image.duration ?? 100000) / 1000));
      image.close();
    }
    if (!frames.length) return false;
    m.frames = frames; m.durs = durs; m.total = durs.reduce((a, c) => a + c, 0); m.w = W; m.h = H;
    return true;
  } catch { return false; } finally { dec.close?.(); }
}

/** GIFs where the browser has no decoder of its own (or it stops early): frames composed here, with each frame's disposal. */
async function decodeGif(m: Media): Promise<boolean> {
  const { parseGIF, decompressFrames } = await import('gifuct-js');
  const gif = parseGIF(await m.blob.arrayBuffer());
  const raw = decompressFrames(gif, true).slice(0, 400);
  if (!raw.length) return false;
  const W = gif.lsd.width, H = gif.lsd.height, k = frameScale(W, H, raw.length);
  const full = document.createElement('canvas'); full.width = W; full.height = H;
  const g = full.getContext('2d', { willReadFrequently: true })!;
  const patch = document.createElement('canvas'), pg = patch.getContext('2d')!;
  const frames: ImageBitmap[] = [], durs: number[] = [];
  let restore: ImageData | null = null;
  for (const f of raw) {
    const { left, top, width, height } = f.dims;
    if (f.disposalType === 3) restore = g.getImageData(0, 0, W, H);
    patch.width = width; patch.height = height;
    pg.putImageData(new ImageData(new Uint8ClampedArray(f.patch), width, height), 0, 0);
    g.drawImage(patch, left, top);
    frames.push(await createImageBitmap(full, k < 1 ? { resizeWidth: Math.max(1, Math.round(W * k)), resizeHeight: Math.max(1, Math.round(H * k)), resizeQuality: 'high' } : {}));
    durs.push(gifDelay(f.delay));
    if (f.disposalType === 2) g.clearRect(left, top, width, height);
    else if (f.disposalType === 3 && restore) g.putImageData(restore, 0, 0);
  }
  m.frames = frames; m.durs = durs; m.total = durs.reduce((a, c) => a + c, 0); m.w = W; m.h = H;
  return true;
}

/** Browsers play a GIF delay of 0 or 10 ms as 100 ms; so does this. */
const gifDelay = (ms: number) => (ms <= 10 ? 100 : Math.max(20, ms));
const sniffType = (b: Uint8Array) => (b[0] === 0x47 && b[1] === 0x49 ? 'image/gif' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b[8] === 0x57 && b[9] === 0x45 ? 'image/webp' : 'image/gif');

async function decodeFrames(m: Media) {
  const head = new Uint8Array(await m.blob.slice(0, 4).arrayBuffer());
  const isGif = head[0] === 0x47 && head[1] === 0x49 && head[2] === 0x46;
  if (await decodeNative(m).catch(() => false)) {
    // a decoder that found a single frame in a GIF that moves has stopped early: the GIF reader below finds them all
    if (!(isGif && m.frames!.length < 2)) return;
    m.frames!.forEach((f) => f.close());
  }
  if (isGif && (await decodeGif(m).catch(() => false))) return;
  const bmp = await createImageBitmap(m.blob);
  m.frames = [bmp]; m.durs = [1000]; m.total = 1000; m.w = bmp.width; m.h = bmp.height;
}
/** The frame a moving picture shows now. */
export function animFrame(m: Media, now = performance.now()) {
  if (!m.frames || m.frames.length < 2) return 0;
  let t = now % m.total!;
  for (let i = 0; i < m.durs!.length; i++) { t -= m.durs![i]; if (t < 0) return i; }
  return 0;
}

export function createMedia(kind: MediaKind, blob: Blob): Promise<Media> {
  if (kind === 'anim') {
    const el = document.createElement('audio');
    const m: Media = { kind, blob, el, url: '', m: new DOMMatrix(), w: 0, h: 0, ready: false };
    return decodeFrames(m).then(() => { m.ready = true; return m; });
  }
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob);
    const el = document.createElement(kind);
    el.src = url; el.preload = 'auto';
    (el as HTMLVideoElement).playsInline = true;
    el.setAttribute('playsinline', '');
    const m: Media = { kind, blob, el, url, m: new DOMMatrix(), w: 0, h: 0, ready: false };
    const done = () => {
      if (m.ready) return;
      m.ready = true;
      if (kind === 'video') {
        const v = el as HTMLVideoElement;
        m.w = v.videoWidth || 640; m.h = v.videoHeight || 360;
      } else { m.w = m.h = 200; }
      res(m);
    };
    el.addEventListener(kind === 'video' ? 'loadeddata' : 'loadedmetadata', done, { once: true });
    el.addEventListener('error', () => rej(el.error), { once: true });
    if (kind === 'video') {
      // show a real frame, not black, before playback
      el.addEventListener('loadedmetadata', () => { try { el.currentTime = Math.min(0.05, (el.duration || 1) / 10); } catch { /* */ } }, { once: true });
    }
    el.load();
  });
}

export async function loadPeaks(m: Media) {
  try {
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    const ac: AudioContext = new AC();
    const buf = await ac.decodeAudioData(await m.blob.arrayBuffer());
    const ch = buf.getChannelData(0), n = 220, step = Math.floor(ch.length / n) || 1;
    const p = new Float32Array(n);
    let mx = 0;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = i * step, e = Math.min(ch.length, j + step); j < e; j += 4) s = Math.max(s, Math.abs(ch[j]));
      p[i] = s; mx = Math.max(mx, s);
    }
    if (mx > 0) for (let i = 0; i < n; i++) p[i] /= mx;
    m.peaks = p;
    ac.close?.();
  } catch { /* sound still plays without a picture of it */ }
}

export const playing = (m: Media) => !m.el.paused && !m.el.ended;

/** Render the media into its layer (for its thumbnail and the saved picture; the screen draws it live). */
export function renderMedia(l: Layer) {
  const m = l.media!;
  const g = l.ctx;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, l.canvas.width, l.canvas.height);
  placeMedia(g, m, new DOMMatrix(), performance.now(), false);
  g.restore();
  l.touch();
}

/** A sheet of the media's own size for a picture in perspective, kept per media and drawn again each frame. */
const sheets = new WeakMap<Media, HTMLCanvasElement>();
/**
 * Draw the media where it lies, `base` mapping the document to g's canvas: by its matrix (moved, turned, scaled or
 * slanted: one transform per frame), or, pulled into perspective, laid on its four corners by the graphics card.
 * `q` overrides its corners (while a frame is being dragged).
 */
export function placeMedia(g: CanvasRenderingContext2D, m: Media, base: DOMMatrix, now = performance.now(), live = true, q = m.q) {
  if (!q) { g.setTransform(base.multiply(m.m)); drawMedia(g, m, now, live); return; }
  const k = Math.min(1, 1280 / Math.max(m.w, m.h)), W = Math.max(1, Math.round(m.w * k)), H = Math.max(1, Math.round(m.h * k));
  let sh = sheets.get(m);
  if (!sh) { sh = document.createElement('canvas'); sheets.set(m, sh); }
  if (sh.width !== W || sh.height !== H) { sh.width = W; sh.height = H; }
  const sg = sh.getContext('2d')!;
  sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, W, H);
  sg.setTransform(k, 0, 0, k, 0, 0);
  drawMedia(sg, m, now, live);
  const sq = q.map((p) => { const r = base.transformPoint(new DOMPoint(p.x, p.y)); return { x: r.x, y: r.y }; });
  if (glWarp(g, sh, sq)) return;
  // no graphics card to lean on: the mesh of small triangles
  g.setTransform(base);
  drawQuad(g, sh, { x: 0, y: 0, w: W, h: H }, q, 12);
}
/** A document point in the media's own units (through its perspective, if any). */
export function mediaLocal(m: Media, x: number, y: number) {
  if (m.q) { const u = unitOf(m.q)(x, y); return { x: u.x * m.w, y: u.y * m.h }; }
  const p = m.m.inverse().transformPoint(new DOMPoint(x, y));
  return { x: p.x, y: p.y };
}

// ---- the speaker (the artist's own drawing): full while it plays, only its rim when silent; coloured by the colour in hand
const speakers: Partial<Record<'on' | 'off', HTMLImageElement>> = {};
/** Resolves once both speaker pictures are in, so sounds already on the paper can be drawn again with them. */
export const speakersReady: Promise<void> = typeof Image === 'undefined' ? Promise.resolve() : Promise.all((['on', 'off'] as const).map((k) => new Promise<void>((res) => {
  const im = new Image();
  im.onload = () => { speakers[k] = im; res(); };
  im.onerror = () => res();
  im.src = `ui/speaker-${k}.webp`;
}))).then(() => {});
const tinted = new Map<string, HTMLCanvasElement>();
function speaker(on: boolean, c: { r: number; g: number; b: number }) {
  const im = speakers[on ? 'on' : 'off'];
  if (!im) return null;
  const key = (on ? 'on' : 'off') + c.r + ',' + c.g + ',' + c.b;
  let cv = tinted.get(key);
  if (!cv) {
    cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight;
    const x = cv.getContext('2d')!;
    x.drawImage(im, 0, 0);
    // the drawing's own shading of light and dark stays in its alpha; the colour takes its place
    x.globalCompositeOperation = 'source-in'; x.fillStyle = `rgb(${c.r},${c.g},${c.b})`; x.fillRect(0, 0, cv.width, cv.height);
    if (tinted.size > 24) tinted.clear();
    tinted.set(key, cv);
  }
  return cv;
}
/** Draw the media in its own units on g (already placed by m.m). `live`: as on screen, with the moving parts. */
export function drawMedia(g: CanvasRenderingContext2D, m: Media, now = performance.now(), live = true) {
  const w = m.w, h = m.h, A = g.globalAlpha;
  g.save();
  if (m.kind === 'anim') {
    const i = live ? animFrame(m, now) : 0, f = m.frames?.[i];
    m.frame = i;
    if (f) g.drawImage(f, 0, 0, w, h);
    g.restore();
    return;
  }
  const a = soundAlpha(m, now), col = m.color ?? (m.kind === 'video' ? { r: 255, g: 255, b: 255 } : { r: 40, g: 40, b: 44 });
  m.shown = a;
  const c = `rgb(${col.r},${col.g},${col.b})`;
  const on = live && playing(m);
  if (m.kind === 'video') {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    try { g.drawImage(m.el as HTMLVideoElement, 0, 0, w, h); } catch { /* not decodable yet */ }
  }
  g.globalAlpha = A * a;
  let bs: number;
  if (m.kind === 'video') bs = vbtn(m);
  else {
    // a speaker on nothing: playing, it is full and its waves run before it; silent, only its rim, and no waves
    bs = h * 0.72;
    const sp = speaker(on, col);
    if (sp) {
      // the picture keeps a clear band round the speaker: the speaker itself spans 0.078–0.922 of its height
      const S = (h * 0.8) / 0.844;
      g.save();
      g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = S * 0.04; g.shadowOffsetY = S * 0.015;
      g.drawImage(sp, w * 0.62 - S * 0.5, h * 0.1 - S * 0.078, S, S);
      g.restore();
    }
  }
  // a video's time line shows at a touch, playing or not; a sound's waves only while it plays
  if (m.kind === 'video' ? a > 0.004 : on) {
    const r = scrubBox(m), t = (m.el.currentTime || 0) / (m.el.duration || 1);
    g.fillStyle = c;
    g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = bs * 0.06;
    if (m.kind === 'audio') {
      const n = m.peaks?.length ?? 72, bw = r.w / n, mid = r.y + r.h / 2;
      for (let i = 0; i < n; i++) {
        const v = m.peaks ? m.peaks[i] : 0.3 + 0.25 * Math.abs(Math.sin(i * 0.7));
        const hh = Math.max(r.h * 0.04, v * r.h);
        g.globalAlpha = A * a * (i / n < t ? 1 : 0.4);
        g.fillRect(r.x + i * bw + bw * 0.2, mid - hh / 2, Math.max(0.5, bw * 0.6), hh);
      }
      g.globalAlpha = A * a;
      g.fillRect(r.x + r.w * t - w * 0.012, r.y - h * 0.06, w * 0.024, r.h + h * 0.12);
    } else {
      // the time line: played part full, the rest faint, and a round mark where the picture is
      const mid = r.y + r.h / 2, th = Math.max(2, bs * 0.09);
      g.globalAlpha = A * a * 0.4; g.beginPath(); g.roundRect(r.x, mid - th / 2, r.w, th, th / 2); g.fill();
      g.globalAlpha = A * a; g.beginPath(); g.roundRect(r.x, mid - th / 2, r.w * t, th, th / 2); g.fill();
      g.beginPath(); g.arc(r.x + r.w * t, mid, bs * 0.2, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }
  g.restore();
}

/** Corners of the media box on the document. */
export function mediaCorners(m: Media): { x: number; y: number }[] {
  if (m.q) return m.q.map((p) => ({ ...p }));
  return [[0, 0], [m.w, 0], [m.w, m.h], [0, m.h]].map(([x, y]) => { const p = m.m.transformPoint(new DOMPoint(x, y)); return { x: p.x, y: p.y }; });
}
/** Is document point (x, y) on the media box? */
export function hitMedia(m: Media, x: number, y: number) {
  if (m.q) return inQuad(m.q, x, y);
  const p = mediaLocal(m, x, y);
  return p.x >= 0 && p.y >= 0 && p.x <= m.w && p.y <= m.h;
}

export function disposeMedia(m: Media) { m.el.pause(); m.frames?.forEach((f) => f.close()); }
