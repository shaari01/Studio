// Recolours the painted Studio icons (ink on the nib, paint on the brush and the palette…) with the colour in hand.
// Each icon has a grey mask of the parts that carry paint, and the mean lightness of those parts as painted.
import { RGB, makeCanvas, ctx2d } from './util';

export const TINT_REF: Record<string, number> = {
  pen: 0.325, brush: 0.221, paint: 0.451, knife: 0.398, smudge: 0.388, eraser: 0.984, palette: 0.406,
  airbrush: 0.682, sponge: 0.431, pastel: 0.487,
  // the basic shapes and lines: grey, tinted in the colour in hand
  'sh-circle': 0.538, 'sh-dashed': 0.504, 'sh-dotted': 0.479, 'sh-hexagon': 0.535, 'sh-line': 0.525,
  'sh-square': 0.533, 'sh-star': 0.534, 'sh-triangle': 0.527, 'sh-wave': 0.449, 'sh-zigzag': 0.453,
};

interface Src { base: ImageData; mask: Uint8ClampedArray; w: number; h: number }
const srcs = new Map<string, Promise<Src | null>>();
const out = new Map<string, string>();

function load(url: string) {
  return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}
function source(name: string) {
  let p = srcs.get(name);
  if (!p) {
    p = Promise.all([load(`ui/${name}.webp`), load(`ui/${name}-m.png`)]).then(([b, m]) => {
      const w = b.naturalWidth, h = b.naturalHeight;
      const c = makeCanvas(w, h), g = ctx2d(c, { willReadFrequently: true });
      g.drawImage(b, 0, 0); const base = g.getImageData(0, 0, w, h);
      g.clearRect(0, 0, w, h); g.drawImage(m, 0, 0, w, h);
      const md = g.getImageData(0, 0, w, h).data, mask = new Uint8ClampedArray(w * h);
      for (let i = 0; i < w * h; i++) mask[i] = md[i * 4];
      return { base, mask, w, h };
    }).catch(() => { srcs.delete(name); return null; }); // try again next time
    srcs.set(name, p);
  }
  return p;
}

/** Shade the colour the way the painted paint was shaded: darker in the folds, lighter on the highlights. */
export function shadeLike(c: number, L: number, ref: number) {
  return L < ref ? (c * L) / ref : c + ((255 - c) * (L - ref)) / Math.max(0.02, 1 - ref);
}

export async function tintedUrl(name: string, col: RGB): Promise<string> {
  const key = name + ':' + col.r + ',' + col.g + ',' + col.b;
  const hit = out.get(key);
  if (hit) return hit;
  const s = await source(name);
  if (!s) return `ui/${name}.webp`;
  const ref = TINT_REF[name] ?? 0.5;
  const img = new ImageData(new Uint8ClampedArray(s.base.data), s.w, s.h), d = img.data;
  for (let i = 0, n = s.w * s.h; i < n; i++) {
    const m = s.mask[i] / 255;
    if (m <= 0) continue;
    const j = i * 4, L = (0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2]) / 255;
    d[j] += (shadeLike(col.r, L, ref) - d[j]) * m;
    d[j + 1] += (shadeLike(col.g, L, ref) - d[j + 1]) * m;
    d[j + 2] += (shadeLike(col.b, L, ref) - d[j + 2]) * m;
  }
  const c = makeCanvas(s.w, s.h); ctx2d(c).putImageData(img, 0, 0);
  const url = c.toDataURL('image/png');
  if (out.size > 60) out.clear();
  out.set(key, url);
  return url;
}

let token = 0;
/** Recolour every <img data-tint="name"> under root; later calls win over slower earlier ones. */
let timer = 0, tries = 0;
export function tintAll(root: ParentNode, col: RGB, now = false) {
  // a colour dragged across the wheel or the eyedropper changes many times a second: recolour once it rests
  clearTimeout(timer);
  if (!now) { timer = window.setTimeout(() => tintAll(root, col, true), 90); return; }
  const t = ++token;
  let missed = false;
  const all = [...root.querySelectorAll<HTMLImageElement>('img[data-tint]')].map(async (im) => {
    const url = await tintedUrl(im.dataset.tint!, col);
    if (!url.startsWith('data:')) missed = true;
    if (t === token) im.src = url;
  });
  // a picture that did not arrive is coloured once it does
  Promise.all(all).then(() => { if (missed && t === token && tries++ < 6) setTimeout(() => { if (t === token) tintAll(root, col, true); }, 1500); });
}

// ---------------------------------------------------------------- the tools cup with the tool in hand standing in it
// cup-back.png is the whole cup, cup-front.png only its front wall; the tool goes between them, entering the opening.
const CUP = { cx: 132.8, cy: 118.7, rx: 54.8, ry: 9.3 };
/** How each painted tool stands in the cup: turn (degrees), drawn size, and how far its centre sits above the opening. */
const STAND: Record<string, [number, number, number]> = {
  pen: [150, 178, 6], brush: [150, 182, 8], paint: [150, 184, 8], knife: [150, 178, 6], airbrush: [150, 172, 4],
  smudge: [150, 178, 6], cutter: [150, 166, 6], ruler: [150, 184, 8], eraser: [150, 150, 36], sponge: [12, 128, 50],
  pastel: [150, 178, 6], charcoal: [150, 178, 6],
};
const imgs = new Map<string, Promise<HTMLImageElement>>();
const img = (u: string) => {
  let p = imgs.get(u);
  if (!p) { p = load(u); if (!u.startsWith('data:')) { imgs.set(u, p); p.catch(() => imgs.delete(u)); } }
  return p;
};
const cups = new Map<string, string>();
export async function cupWithTool(tool: string, col: RGB): Promise<string> {
  const tinted = tool in TINT_REF;
  const key = tool + (tinted ? ':' + col.r + ',' + col.g + ',' + col.b : '');
  const hit = cups.get(key); if (hit) return hit;
  const [back, front, t] = await Promise.all([img('ui/cup-back.png'), img('ui/cup-front.png'), tinted ? tintedUrl(tool, col).then(img) : img(`ui/${tool}.webp`)]);
  const S = 256, c = makeCanvas(S, S), g = ctx2d(c);
  // the cup a little smaller and at the bottom, so the tool has room to stand up out of it
  const k = 0.8; g.translate((S * (1 - k)) / 2, S * (1 - k)); g.scale(k, k);
  g.drawImage(back, 0, 0, S, S);
  const [rot, size, up] = STAND[tool] ?? [150, 190, -30];
  g.save();
  g.beginPath(); g.rect(0, 0, S, CUP.cy); g.ellipse(CUP.cx, CUP.cy, CUP.rx, CUP.ry, 0, 0, Math.PI * 2); g.clip();
  g.translate(CUP.cx + 4, CUP.cy - up); g.rotate((rot * Math.PI) / 180);
  g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 6; g.shadowOffsetY = 3;
  g.drawImage(t, -size / 2, -size / 2, size, size);
  g.restore();
  g.drawImage(front, 0, 0, S, S);
  const url = c.toDataURL('image/png');
  if (cups.size > 40) cups.clear();
  cups.set(key, url);
  return url;
}
