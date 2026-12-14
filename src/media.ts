// Video and sound placed on a layer (Studio). The layer's pixels are rendered from the media:
// a video shows its current frame with a play triangle while paused; a sound shows a small play tile.
import type { Layer } from './doc';

export interface Media {
  kind: 'video' | 'audio';
  blob: Blob;
  el: HTMLVideoElement | HTMLAudioElement;
  url: string;
  /** local (w×h) → document */
  m: DOMMatrix;
  w: number; h: number;
  peaks?: Float32Array;
  ready: boolean;
}

export function createMedia(kind: 'video' | 'audio', blob: Blob): Promise<Media> {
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

/** Render the media into its layer. */
export function renderMedia(l: Layer) {
  const m = l.media!;
  const g = l.ctx;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, l.canvas.width, l.canvas.height);
  g.setTransform(m.m);
  const w = m.w, h = m.h;
  if (m.kind === 'video') {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    try { g.drawImage(m.el as HTMLVideoElement, 0, 0, w, h); } catch { /* not decodable yet */ }
    if (!playing(m)) playGlyph(g, w / 2, h / 2, Math.min(w, h) * 0.16, true);
  } else {
    tile(g, w, h);
    if (playing(m)) pauseGlyph(g, w / 2, h / 2, w * 0.2);
    else playGlyph(g, w / 2 + w * 0.03, h / 2, w * 0.22, false);
  }
  g.restore();
  l.touch();
}

function tile(g: CanvasRenderingContext2D, w: number, h: number) {
  const r = w * 0.2;
  g.save();
  g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = w * 0.08; g.shadowOffsetY = w * 0.03;
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#4b5260'); gr.addColorStop(0.5, '#2a2f38'); gr.addColorStop(1, '#16191f');
  g.fillStyle = gr; g.beginPath(); g.roundRect(w * 0.04, h * 0.04, w * 0.92, h * 0.92, r); g.fill();
  g.restore();
  const hi = g.createLinearGradient(0, 0, 0, h * 0.5);
  hi.addColorStop(0, 'rgba(255,255,255,.35)'); hi.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hi; g.beginPath(); g.roundRect(w * 0.1, h * 0.08, w * 0.8, h * 0.36, r * 0.7); g.fill();
}

function playGlyph(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, disc: boolean) {
  g.save();
  if (disc) {
    g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.arc(cx, cy, r * 1.25, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = r * 0.08; g.stroke();
  }
  g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = r * 0.25;
  const gr = g.createLinearGradient(0, cy - r, 0, cy + r);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#c9ced6');
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(cx - r * 0.45, cy - r * 0.7); g.lineTo(cx + r * 0.75, cy); g.lineTo(cx - r * 0.45, cy + r * 0.7); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = r * 0.12; g.strokeStyle = gr; g.stroke(); g.fill();
  g.restore();
}
function pauseGlyph(g: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  g.save();
  g.fillStyle = '#f2f4f7'; g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = r * 0.25;
  g.beginPath(); g.roundRect(cx - r * 0.6, cy - r * 0.7, r * 0.4, r * 1.4, r * 0.1); g.roundRect(cx + r * 0.2, cy - r * 0.7, r * 0.4, r * 1.4, r * 0.1); g.fill();
  g.restore();
}

/** Corners of the media box on the document. */
export function mediaCorners(m: Media) {
  return [[0, 0], [m.w, 0], [m.w, m.h], [0, m.h]].map(([x, y]) => m.m.transformPoint(new DOMPoint(x, y)));
}
/** Is document point (x, y) on the media box? */
export function hitMedia(m: Media, x: number, y: number) {
  const p = m.m.inverse().transformPoint(new DOMPoint(x, y));
  return p.x >= 0 && p.y >= 0 && p.x <= m.w && p.y <= m.h;
}

export function disposeMedia(m: Media) { m.el.pause(); }
