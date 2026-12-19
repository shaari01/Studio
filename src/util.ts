// Shared math + colour helpers.

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export interface RGB { r: number; g: number; b: number } // 0..255
export interface HSV { h: number; s: number; v: number } // h 0..360, s/v 0..1

export function hsvToRgb(h: number, s: number, v: number): RGB {
  h = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
}

export function rgbToHsv({ r, g, b }: RGB): HSV {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: max ? d / max : 0, v: max };
}

export const rgbStr = (c: RGB, a = 1) => (a >= 1 ? `rgb(${c.r},${c.g},${c.b})` : `rgba(${c.r},${c.g},${c.b},${a})`);
export const hex = (c: RGB) => '#' + [c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, '0')).join('');
export function parseHex(h: string): RGB {
  const n = parseInt(h.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
export const mixRgb = (a: RGB, b: RGB, t: number): RGB => ({ r: lerp(a.r, b.r, t), g: lerp(a.g, b.g, t), b: lerp(a.b, b.b, t) });
export const shade = (c: RGB, t: number): RGB => (t >= 0 ? mixRgb(c, { r: 255, g: 255, b: 255 }, t) : mixRgb(c, { r: 0, g: 0, b: 0 }, -t));
export const roundRgb = (c: RGB): RGB => ({ r: Math.round(c.r), g: Math.round(c.g), b: Math.round(c.b) });

// Deterministic PRNG so procedural brushes are identical on every device.
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
export const ctx2d = (c: HTMLCanvasElement, opts?: CanvasRenderingContext2DSettings) =>
  c.getContext('2d', opts) as CanvasRenderingContext2D;

export function freeCanvas(c: HTMLCanvasElement | null | undefined) {
  // Releasing backing store matters on iOS, whose total canvas memory is capped.
  if (c) { c.width = 1; c.height = 1; }
}

export interface Rect { x: number; y: number; w: number; h: number }
export const emptyRect = (): Rect => ({ x: Infinity, y: Infinity, w: -Infinity, h: -Infinity });
export function rectUnionPt(r: Rect, x: number, y: number, rad: number) {
  if (!isFinite(r.x)) { r.x = x - rad; r.y = y - rad; r.w = r.h = rad * 2; return; }
  const x0 = Math.min(r.x, x - rad), y0 = Math.min(r.y, y - rad);
  const x1 = Math.max(r.x + r.w, x + rad), y1 = Math.max(r.y + r.h, y + rad);
  r.x = x0; r.y = y0; r.w = x1 - x0; r.h = y1 - y0;
}
export function rectUnion(a: Rect, b: Rect) {
  if (!isFinite(b.x)) return;
  rectUnionPt(a, b.x, b.y, 0); rectUnionPt(a, b.x + b.w, b.y + b.h, 0);
}
export function clipRect(r: Rect, w: number, h: number): Rect | null {
  if (!isFinite(r.x)) return null;
  const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(w, Math.ceil(r.x + r.w)), y1 = Math.min(h, Math.ceil(r.y + r.h));
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export const isTouchDevice = () => matchMedia('(pointer: coarse)').matches;
export const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** The paper as first opened: the visible screen area at native resolution, so it fills the screen. */
export function defaultSize() {
  const dpr = Math.min(3, devicePixelRatio || 1);
  const cap = isTouchDevice() ? 4096 : 6000;
  const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
  const k = Math.min(1, cap / Math.max(W, H));
  return { w: Math.round(W * k), h: Math.round(H * k) };
}

/** Studio on a tablet draws its interface larger by this factor (1 on a phone); set by the UI. */
export const uiScale = { k: 1 };
