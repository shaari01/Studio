// Recolours the painted Studio icons (ink on the nib, paint on the brush and the palette…) with the colour in hand.
// Each icon has a grey mask of the parts that carry paint, and the mean lightness of those parts as painted.
import { RGB, makeCanvas, ctx2d } from './util';

export const TINT_REF: Record<string, number> = {
  pen: 0.19, brush: 0.154, marker: 0.422, paint: 0.383, knife: 0.418, palette: 0.495,
  airbrush: 0.711, sponge: 0.42, roller: 0.453, 'sponge-long': 0.436, pastel: 0.453,
  // the basic shapes and lines: grey, tinted in the colour in hand
  'sh-circle': 0.538, 'sh-dashed': 0.504, 'sh-dotted': 0.479, 'sh-hexagon': 0.535, 'sh-line': 0.525,
  'sh-square': 0.533, 'sh-star': 0.534, 'sh-triangle': 0.527, 'sh-wave': 0.449, 'sh-zigzag': 0.453,
  'sh-heart': 0.531, 'sh-diamond': 0.53, 'sh-parallelogram': 0.525, 'sh-crescent': 0.507, 'sh-spade': 0.513,
  'sh-club': 0.516, 'sh-arrowup': 0.517, 'sh-arrowdown': 0.515, 'sh-arrowleft': 0.514, 'sh-arrowright': 0.516,
  'sh-move': 0.5, 'sh-cloud': 0.524, 'sh-bubble': 0.521, 'sh-bolt': 0.521, 'sh-pentagon': 0.525,
  'sh-octagon': 0.526, 'sh-trapezoid': 0.521, 'sh-ellipse': 0.527, 'sh-drop': 0.517, 'sh-leaf': 0.527,
  'sh-burst': 0.527, 'sh-crown': 0.505, 'sh-shield': 0.522, 'sh-bookmark': 0.517, 'sh-infinity': 0.494,
  'sh-spiral': 0.493, 'sh-dblarrow': 0.487, 'sh-uturn': 0.491, 'sh-refresh': 0.493, 'sh-diagarrow': 0.494,
  // the glossy square that fills the background: its black body takes the colour, its gloss stays light
  bgfill: 0.072,
};
/** Black glossy pictures: the colour fills the body and the painted light is laid over it, as on glass. */
const GLASS = new Set(['bgfill']);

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
      // no larger than the screen ever shows it (the palette's picture is 597 wide for a tab of a few dozen points):
      // recolouring it then takes a fraction of the time, so the colour reaches the tab at once
      const k = Math.min(1, 400 / Math.max(b.naturalWidth, b.naturalHeight));
      const w = Math.round(b.naturalWidth * k), h = Math.round(b.naturalHeight * k);
      const c = makeCanvas(w, h), g = ctx2d(c, { willReadFrequently: true });
      g.drawImage(b, 0, 0, w, h); const base = g.getImageData(0, 0, w, h);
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
  const glass = GLASS.has(name);
  for (let i = 0, n = s.w * s.h; i < n; i++) {
    const m = s.mask[i] / 255;
    if (m <= 0) continue;
    if (glass) {
      const j = i * 4, L = (0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2]) / 255, f = (0.8 + 0.2 * Math.min(1, L / 0.1)) * (1 - L);
      d[j] += (col.r * f + 255 * L - d[j]) * m;
      d[j + 1] += (col.g * f + 255 * L - d[j + 1]) * m;
      d[j + 2] += (col.b * f + 255 * L - d[j + 2]) * m;
      continue;
    }
    const j = i * 4, L = (0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2]) / 255;
    d[j] += (shadeLike(col.r, L, ref) - d[j]) * m;
    d[j + 1] += (shadeLike(col.g, L, ref) - d[j + 1]) * m;
    d[j + 2] += (shadeLike(col.b, L, ref) - d[j + 2]) * m;
  }
  const c = makeCanvas(s.w, s.h); ctx2d(c).putImageData(img, 0, 0);
  const url = c.toDataURL('image/png');
  if (out.size > 160) out.clear();
  out.set(key, url);
  return url;
}

/** Put a canvas with the same picture (and the same class) in place of the <img>. */
function plainCanvas(im: HTMLImageElement) {
  const name = im.dataset.plain!;
  load(`ui/${name}.webp`).then((b) => {
    if (!im.isConnected) return;
    const c = makeCanvas(b.naturalWidth, b.naturalHeight);
    ctx2d(c).drawImage(b, 0, 0);
    c.className = im.className; c.dataset.plain = name; c.dataset.done = '1';
    im.replaceWith(c);
  }, () => {});
}

const plains = new Map<string, Promise<string>>();
export function plainUrl(name: string) {
  let p = plains.get(name);
  if (!p) {
    p = load(`ui/${name}.webp`).then((b) => { const c = makeCanvas(b.naturalWidth, b.naturalHeight); ctx2d(c).drawImage(b, 0, 0); return c.toDataURL('image/png'); });
    p.catch(() => plains.delete(name));
    plains.set(name, p);
  }
  return p;
}

let token = 0;
/** Recolour every <img data-tint="name"> under root; later calls win over slower earlier ones. */
let timer = 0, tries = 0;
export function tintAll(root: ParentNode, col: RGB, now = false) {
  // a colour dragged across the wheel or the eyedropper changes many times a second: recolour once it rests
  clearTimeout(timer);
  if (!now) { timer = window.setTimeout(() => tintAll(root, col, true), 40); return; }
  const t = ++token;
  let missed = false;
  // dark pictures (the charcoal) are shown on a canvas, not as a picture: a tablet's or phone's dark mode inverts
  // dark pictures (the black charcoal came out white), never what is drawn on a canvas
  root.querySelectorAll<HTMLImageElement>('img[data-plain]').forEach((im) => { plainCanvas(im); });
  // the palette first (the colour shows where the eye is), then the rest, one at a time, each after the screen has
  // had its turn
  const ims = [...root.querySelectorAll<HTMLImageElement>('img[data-tint]')].sort((a, b) => (b.dataset.tint === 'palette' ? 1 : 0) - (a.dataset.tint === 'palette' ? 1 : 0));
  const all = ims.map(async (im, i) => {
    if (i) await new Promise((r) => setTimeout(r, 0));
    if (t !== token) return;
    const url = await tintedUrl(im.dataset.tint!, col);
    if (!url.startsWith('data:')) missed = true;
    if (t === token) im.src = url;
  });
  // a picture that did not arrive is coloured once it does
  Promise.all(all).then(() => { if (missed && t === token && tries++ < 6) setTimeout(() => { if (t === token) tintAll(root, col, true); }, 1500); });
}

// ---------------------------------------------------------------- the tools cup with the tool in hand standing in it
// cup-back.png is the whole cup, cup-front.png only its front wall; the tool goes between them, entering the opening.
// (the old cup's opening, before the artist's v8 pictures; kept for reference)
const CUP = { cx: 132.8, cy: 118.7, rx: 54.8, ry: 9.3 }; void CUP;
/** How each painted tool stands in the cup: turn (degrees), drawn size, and how far its centre sits above the opening. */
// The painted tools lie flat with their tip to the left; standing in the cup they are turned tip-up.
const STAND: Record<string, [number, number, number]> = {
  pen: [80, 168, 32], brush: [80, 172, 34], marker: [80, 168, 32], paint: [80, 172, 34], knife: [80, 168, 32],
  airbrush: [80, 164, 28], smudge: [80, 168, 32], cutter: [80, 164, 30], ruler: [80, 172, 34], pastel: [80, 168, 32],
  charcoal: [80, 168, 32], eraser: [78, 112, 30], sponge: [8, 120, 40], roller: [80, 132, 30],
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
  // the artist's cup (orders v8, ch. 6), in the frame its three pictures share (341×584, tools-cup.webp): the empty
  // cup behind, the tool in hand, the cup's front over it, so the tool stands inside the cup
  const FW = 341, FH = 584, c = makeCanvas(FW * 2, FH * 2), g = ctx2d(c);
  g.scale(2, 2);
  g.drawImage(back, 0, 0, FW, FH);
  const [rot, size0] = STAND[tool] ?? [80, 168, 32];
  // the artist's note: every tool a little larger in the cup, so the hand knows what it holds; a long tool keeps its
  // top just inside the frame and sinks the rest into the cup, a short one (the sponge, the eraser) rises out of the
  // opening instead of drowning in it
  const L = 372 * (size0 / 168) * 1.2;
  const ox = 182, oy = 250, a = (rot * Math.PI) / 180;
  const k1 = L / Math.max(t.naturalWidth, t.naturalHeight);
  const tall = Math.abs(Math.sin(a)) * t.naturalWidth * k1 + Math.abs(Math.cos(a)) * t.naturalHeight * k1;
  g.save();
  g.translate(ox, Math.max(10 + tall / 2, oy - tall * 0.22)); g.rotate(a);
  g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 8; g.shadowOffsetY = 4;
  const k2 = L / Math.max(t.naturalWidth, t.naturalHeight), w = t.naturalWidth * k2, h = t.naturalHeight * k2;
  g.drawImage(t, -w / 2, -h / 2, w, h);
  g.restore();
  g.drawImage(front, 0, 0, FW, FH);
  const url = c.toDataURL('image/png');
  if (cups.size > 40) cups.clear();
  cups.set(key, url);
  return url;
}
