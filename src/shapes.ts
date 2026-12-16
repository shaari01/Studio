// Ruler shapes drawn by dragging on the paper. Free: the shape stretches to the drag. One still finger (Shift):
// regular and in proportion. Two still fingers (Shift+Alt): regular and drawn out from the centre.
export type ShapeKind = 'line' | 'dashed' | 'dotted' | 'zigzag' | 'wave' | 'circle' | 'triangle' | 'square' | 'star' | 'hexagon'
  | 'heart' | 'diamond' | 'parallelogram' | 'crescent' | 'spade' | 'club' | 'arrowup' | 'arrowdown' | 'arrowleft' | 'arrowright'
  | 'move' | 'cloud' | 'bubble' | 'bolt' | 'pentagon' | 'octagon' | 'trapezoid' | 'ellipse' | 'drop' | 'leaf' | 'burst' | 'crown'
  | 'shield' | 'bookmark' | 'infinity' | 'spiral' | 'dblarrow' | 'uturn' | 'refresh' | 'diagarrow';
export const SHAPES: ShapeKind[] = ['line', 'dashed', 'dotted', 'zigzag', 'wave', 'circle', 'triangle', 'square', 'star', 'hexagon',
  'pentagon', 'octagon', 'ellipse', 'diamond', 'parallelogram', 'trapezoid', 'heart', 'spade', 'club', 'crescent', 'drop', 'leaf',
  'burst', 'cloud', 'bolt', 'bubble', 'shield', 'bookmark', 'crown', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'diagarrow',
  'dblarrow', 'move', 'uturn', 'refresh', 'infinity', 'spiral'];
/** The shapes Sketch has always had (it carries no pictures for the newer ones). */
export const BASIC_SHAPES = SHAPES.slice(0, 10);
export const isLine = (k: ShapeKind) => k === 'line' || k === 'dashed' || k === 'dotted' || k === 'zigzag' || k === 'wave';
interface P { x: number; y: number }

function raw(k: ShapeKind): P[] {
  const poly = (n: number, r: (i: number) => number, off = 0) => Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + off + (i * Math.PI * 2) / n;
    return { x: Math.cos(a) * r(i), y: Math.sin(a) * r(i) };
  });
  if (k === 'triangle') return poly(3, () => 1);
  if (k === 'hexagon') return poly(6, () => 1);
  if (k === 'star') return poly(10, (i) => (i % 2 ? 0.4 : 1));
  if (k === 'pentagon') return poly(5, () => 1);
  if (k === 'octagon') return poly(8, () => 1, Math.PI / 8);
  if (k === 'burst') return poly(18, (i) => (i % 2 ? 0.7 : 1));
  return [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
}
function bbox(p: P[]) {
  const xs = p.map((q) => q.x), ys = p.map((q) => q.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  return { x0, y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
}
/** Unit outline of each polygon, normalised to its own bounding box [0,1]². */
function outline(k: ShapeKind): P[] {
  const p = raw(k), b = bbox(p);
  return p.map((q) => ({ x: (q.x - b.x0) / b.w, y: (q.y - b.y0) / b.h }));
}
// ---------------------------------------------------------------- drawn shapes
// Each is drawn in its own box (vb = width, height), filled, with an optional part stroked in round line
// (sw wide, in the same units), so a stretched shape keeps an even line.
interface Def { vb: [number, number]; fill?: string | ((p: Path2D) => void); stroke?: string | ((p: Path2D) => void); sw?: number }
const circ = (p: Path2D, x: number, y: number, r: number) => { p.moveTo(x + r, y); p.arc(x, y, r, 0, Math.PI * 2); };
/** Filled arrow head: tip at (x, y), pointing along angle a, len long and wid wide. */
const head = (p: Path2D, x: number, y: number, a: number, len: number, wid: number) => {
  const ux = Math.cos(a), uy = Math.sin(a), bx = x - ux * len, by = y - uy * len;
  p.moveTo(x, y); p.lineTo(bx - uy * wid / 2, by + ux * wid / 2); p.lineTo(bx + uy * wid / 2, by - ux * wid / 2); p.closePath();
};
const DEFS: Partial<Record<ShapeKind, Def>> = {
  heart: { vb: [100, 90], fill: 'M50 88C20 66 2 48 2 28C2 12 14 2 28 2C38 2 46 8 50 16C54 8 62 2 72 2C86 2 98 12 98 28C98 48 80 66 50 88Z' },
  diamond: { vb: [80, 100], fill: 'M40 0L80 50L40 100L0 50Z' },
  parallelogram: { vb: [120, 70], fill: 'M30 0H120L90 70H0Z' },
  trapezoid: { vb: [120, 70], fill: 'M26 0H94L120 70H0Z' },
  ellipse: { vb: [100, 74], fill: (p) => p.ellipse(50, 37, 50, 37, 0, 0, Math.PI * 2) },
  crescent: { vb: [64, 100], fill: 'M62 2.6A47.5 47.5 0 1 0 62 97.4A49 49 0 0 1 62 2.6Z' },
  spade: { vb: [90, 100], fill: 'M45 0C60 20 90 38 90 58C90 74 78 82 66 82C58 82 52 78 49 72C50 84 56 94 64 100H26C34 94 40 84 41 72C38 78 32 82 24 82C12 82 0 74 0 58C0 38 30 20 45 0Z' },
  club: { vb: [100, 100], fill: (p) => {
    circ(p, 50, 23, 22); circ(p, 23, 56, 22); circ(p, 77, 56, 22); circ(p, 50, 50, 16);
    p.moveTo(45, 58); p.lineTo(55, 58); p.lineTo(64, 100); p.lineTo(36, 100); p.closePath();
  } },
  drop: { vb: [70, 100], fill: 'M35 0C35 0 70 42 70 65C70 85 54 100 35 100C16 100 0 85 0 65C0 42 35 0 35 0Z' },
  leaf: { vb: [100, 100], sw: 6, fill: 'M98 2C60 2 22 10 15 50C12 66 18 78 25 84C34 91 50 90 62 82C94 60 98 26 98 2Z', stroke: 'M5 95C26 72 48 50 70 30' },
  cloud: { vb: [120, 72], fill: 'M30 70C13 70 2 60 2 47C2 34 13 25 26 26C28 12 40 2 56 2C72 2 84 12 86 25C90 22 96 21 100 22C111 24 118 34 118 46C118 59 108 70 94 70Z' },
  bolt: { vb: [72, 100], fill: 'M46 0L4 58H32L20 100L68 38H40L56 0Z' },
  bubble: { vb: [100, 92], fill: 'M10 0H90Q100 0 100 10V60Q100 70 90 70H36L16 92L20 70H10Q0 70 0 60V10Q0 0 10 0Z' },
  shield: { vb: [84, 100], fill: 'M42 0C56 10 70 12 84 12V44C84 72 66 90 42 100C18 90 0 72 0 44V12C14 12 28 10 42 0Z' },
  bookmark: { vb: [64, 100], fill: 'M0 0H64V100L32 76L0 100Z' },
  crown: { vb: [100, 90], fill: (p) => {
    p.addPath(new Path2D('M6 20L27 48L50 10L73 48L94 20L88 68H12Z M12 76H88V88H12Z'));
    circ(p, 6, 16, 6); circ(p, 50, 7, 7); circ(p, 94, 16, 6);
  } },
  arrowup: { vb: [80, 100], fill: 'M40 0L80 44H56V100H24V44H0Z' },
  arrowdown: { vb: [80, 100], fill: 'M40 100L80 56H56V0H24V56H0Z' },
  arrowleft: { vb: [100, 80], fill: 'M0 40L44 0V24H100V56H44V80Z' },
  arrowright: { vb: [100, 80], fill: 'M100 40L56 0V24H0V56H56V80Z' },
  diagarrow: { vb: [100, 100], fill: 'M40 0H100V60L79 39L20 98L2 80L61 21Z' },
  dblarrow: { vb: [120, 50], fill: 'M0 25L26 0V15H94V0L120 25L94 50V35H26V50Z' },
  move: { vb: [100, 100], fill: 'M50 0L66 18H56V44H82V34L100 50L82 66V56H56V82H66L50 100L34 82H44V56H18V66L0 50L18 34V44H44V18H34Z' },
  uturn: { vb: [100, 92], sw: 11, stroke: 'M30 22H60C78 22 92 36 92 54C92 72 78 86 60 86H24', fill: (p) => head(p, 2, 22, Math.PI, 36, 44) },
  refresh: { vb: [100, 100], sw: 11, stroke: (p) => p.arc(46, 56, 38, -Math.PI / 9, Math.PI * 2 - (Math.PI * 7) / 18),
    fill: (p) => { const a = -(Math.PI * 7) / 18, x = 46 + 38 * Math.cos(a), y = 56 + 38 * Math.sin(a), d = a + Math.PI / 2;
      head(p, x + 18 * Math.cos(d), y + 18 * Math.sin(d), d, 30, 32); } },
  infinity: { vb: [120, 62], sw: 10, stroke: 'M60 31C48 13 37 7 27 7C13 7 6 19 6 31C6 43 13 55 27 55C37 55 48 49 60 31C72 13 83 7 93 7C107 7 114 19 114 31C114 43 107 55 93 55C83 55 72 49 60 31Z' },
  spiral: { vb: [100, 100], sw: 8, stroke: (p) => {
    const turns = 3.2, n = 220, R = 45;
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = t * turns * Math.PI * 2, r = 2 + t * (R - 2);
      const x = 50 + Math.cos(a) * r, y = 50 + Math.sin(a) * r;
      i ? p.lineTo(x, y) : p.moveTo(x, y);
    }
  } },
};
const built = new Map<ShapeKind, { fill?: Path2D; stroke?: Path2D }>();
function base(k: ShapeKind, d: Def) {
  let b = built.get(k);
  if (!b) {
    const mk = (x?: string | ((p: Path2D) => void)) => { if (!x) return undefined; if (typeof x === 'string') return new Path2D(x); const p = new Path2D(); x(p); return p; };
    b = { fill: mk(d.fill), stroke: mk(d.stroke) };
    built.set(k, b);
  }
  return b;
}
/** The drawn shape fitted to the box: a part to fill, a part to stroke and its width. Null for polygons and lines. */
/** The outlines of a straight-edged drawn shape (M, L, H, V, Z only), or null for one with curves. */
const polyCache = new Map<string, P[][] | null>();
function polyOf(d: string): P[][] | null {
  if (polyCache.has(d)) return polyCache.get(d)!;
  let out: P[][] | null = [];
  const tok = d.match(/[A-Za-z]|-?\d*\.?\d+/g) ?? [];
  let cmd = '', cur: P[] = [], x = 0, y = 0;
  for (let i = 0; i < tok.length && out; ) {
    const t = tok[i];
    if (/[A-Za-z]/.test(t)) { cmd = t; i++; if (cmd === 'Z') { if (cur.length) out.push(cur); cur = []; } else if (!'MLHV'.includes(cmd)) out = null; continue; }
    if (cmd === 'M' || cmd === 'L') { x = +tok[i]; y = +tok[i + 1]; i += 2; if (cmd === 'M' && cur.length) { out.push(cur); cur = []; } cur.push({ x, y }); if (cmd === 'M') cmd = 'L'; }
    else if (cmd === 'H') { x = +tok[i++]; cur.push({ x, y }); }
    else if (cmd === 'V') { y = +tok[i++]; cur.push({ x, y }); }
    else i++;
  }
  if (out && cur.length) out.push(cur);
  polyCache.set(d, out);
  return out;
}
/** A closed outline with each corner rounded to r (smaller where the edges beside it are short). */
export function roundedPoly(p: Path2D | CanvasRenderingContext2D, pts: P[], r: number) {
  const n = pts.length;
  if (n < 3 || r <= 0) { pts.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y))); p.closePath(); return; }
  const mid = (a: P, b: P) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const start = mid(pts[n - 1], pts[0]);
  p.moveTo(start.x, start.y);
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
    const la = Math.hypot(b.x - a.x, b.y - a.y), lc = Math.hypot(c.x - b.x, c.y - b.y);
    // a corner takes at most what reaches half way along each edge beside it
    const ang = Math.abs(Math.atan2((a.x - b.x) * (c.y - b.y) - (a.y - b.y) * (c.x - b.x), (a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)));
    const t = Math.tan(ang / 2) || 1e-6;
    const rr = Math.min(r, (Math.min(la, lc) / 2) * t);
    p.arcTo(b.x, b.y, c.x, c.y, Math.max(0, rr));
  }
  p.closePath();
}

export function shapePaths(k: ShapeKind, box: { x: number; y: number; w: number; h: number }, round = 0) {
  const d = DEFS[k];
  if (!d) return null;
  // straight-edged shapes: their corners rounded as asked (smooth), or kept sharp (rough)
  const polys = round > 0 && typeof d.fill === 'string' && !d.stroke ? polyOf(d.fill) : null;
  if (polys) {
    const sx0 = box.w / d.vb[0], sy0 = box.h / d.vb[1], q = new Path2D();
    for (const poly of polys) roundedPoly(q, poly.map((v) => ({ x: box.x + v.x * sx0, y: box.y + v.y * sy0 })), round * 0.3 * Math.min(Math.abs(box.w), Math.abs(box.h)));
    return { fill: q, stroke: undefined, lw: 0 };
  }
  const b = base(k, d), sx = box.w / d.vb[0], sy = box.h / d.vb[1];
  const m = new DOMMatrix([sx, 0, 0, sy, box.x, box.y]);
  const fit = (p?: Path2D) => { if (!p) return undefined; const q = new Path2D(); q.addPath(p, m); return q; };
  return { fill: fit(b.fill), stroke: fit(b.stroke), lw: (d.sw ?? 0) * Math.min(Math.abs(sx), Math.abs(sy)) };
}

/** Width / height of the regular shape. */
function aspect(k: ShapeKind) {
  if (k === 'circle' || k === 'square') return 1;
  const d = DEFS[k];
  if (d) return d.vb[0] / d.vb[1];
  const b = bbox(raw(k));
  return b.w / b.h;
}

/** Box (x, y, w, h) the shape fills, from the drag start a to the finger b. */
export function shapeBox(k: ShapeKind, a: P, b: P, shift: boolean, alt: boolean) {
  let dx = b.x - a.x, dy = b.y - a.y;
  if (shift) {
    const ar = aspect(k); // width / height
    const s = Math.max(Math.abs(dx), Math.abs(dy));
    let w = ar >= 1 ? s : s * ar, h = ar >= 1 ? s / ar : s;
    // follow the finger as far as it went
    const k2 = Math.max(Math.abs(dx) / w, Math.abs(dy) / h);
    w *= k2; h *= k2;
    dx = Math.sign(dx || 1) * w; dy = Math.sign(dy || 1) * h;
  }
  if (alt) return { x: a.x - Math.abs(dx), y: a.y - Math.abs(dy), w: Math.abs(dx) * 2, h: Math.abs(dy) * 2 };
  return { x: Math.min(a.x, a.x + dx), y: Math.min(a.y, a.y + dy), w: Math.abs(dx), h: Math.abs(dy) };
}

/** A straight line: Shift snaps it to every 45°, Alt draws it out both ways from the start. */
export function lineEnds(a: P, b: P, shift: boolean, alt: boolean): [P, P] {
  let dx = b.x - a.x, dy = b.y - a.y;
  if (shift) {
    const L = Math.hypot(dx, dy), ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    dx = Math.cos(ang) * L; dy = Math.sin(ang) * L;
  }
  return alt ? [{ x: a.x - dx, y: a.y - dy }, { x: a.x + dx, y: a.y + dy }] : [a, { x: a.x + dx, y: a.y + dy }];
}

/** Trace the shape into the current path of g, in whatever space g is in (the points are given in it). */
export function tracePath(g: CanvasRenderingContext2D, k: ShapeKind, box: { x: number; y: number; w: number; h: number }, round = 0) {
  g.beginPath();
  if (k === 'circle') { g.ellipse(box.x + box.w / 2, box.y + box.h / 2, Math.max(0.1, box.w / 2), Math.max(0.1, box.h / 2), 0, 0, Math.PI * 2); return; }
  const pts = outline(k).map((p) => ({ x: box.x + p.x * box.w, y: box.y + p.y * box.h }));
  roundedPoly(g, pts, round * 0.3 * Math.min(Math.abs(box.w), Math.abs(box.h)));
}

/** Points of a straight, zigzag or wavy line from p to q, for a stroke w wide. */
export function linePoints(k: ShapeKind, p: P, q: P, w: number): P[] {
  const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy);
  if (k === 'line' || k === 'dashed' || k === 'dotted' || L < 1) return [p, q];
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const amp = Math.max(w * 2.5, L * 0.045), half = amp * 1.15;
  const n = Math.max(2, Math.round(L / half));
  const out: P[] = [];
  if (k === 'zigzag') {
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * L, o = i === 0 || i === n ? 0 : (i % 2 ? amp : -amp);
      out.push({ x: p.x + ux * t + nx * o, y: p.y + uy * t + ny * o });
    }
  } else {
    const m = n * 10;
    for (let i = 0; i <= m; i++) {
      const t = (i / m) * L, o = Math.sin((i / m) * n * Math.PI) * amp;
      out.push({ x: p.x + ux * t + nx * o, y: p.y + uy * t + ny * o });
    }
  }
  return out;
}

/** Dash pattern for a line w wide: dashes, round dots, or none. */
export function lineDash(k: ShapeKind, w: number): number[] {
  return k === 'dashed' ? [w * 3.2, w * 2.4] : k === 'dotted' ? [0.001, w * 2.2] : [];
}
