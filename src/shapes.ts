// Ruler shapes drawn by dragging on the paper. Free: the shape stretches to the drag. One still finger (Shift):
// regular and in proportion. Two still fingers (Shift+Alt): regular and drawn out from the centre.
export type ShapeKind = 'line' | 'dashed' | 'dotted' | 'zigzag' | 'wave' | 'circle' | 'triangle' | 'square' | 'star' | 'hexagon';
export const SHAPES: ShapeKind[] = ['line', 'dashed', 'dotted', 'zigzag', 'wave', 'circle', 'triangle', 'square', 'star', 'hexagon'];
export const isLine = (k: ShapeKind) => k === 'line' || k === 'dashed' || k === 'dotted' || k === 'zigzag' || k === 'wave';
interface P { x: number; y: number }

function raw(k: ShapeKind): P[] {
  const poly = (n: number, r: (i: number) => number) => Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
    return { x: Math.cos(a) * r(i), y: Math.sin(a) * r(i) };
  });
  if (k === 'triangle') return poly(3, () => 1);
  if (k === 'hexagon') return poly(6, () => 1);
  if (k === 'star') return poly(10, (i) => (i % 2 ? 0.4 : 1));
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
/** Width / height of the regular shape. */
function aspect(k: ShapeKind) {
  if (k === 'circle' || k === 'square') return 1;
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
export function tracePath(g: CanvasRenderingContext2D, k: ShapeKind, box: { x: number; y: number; w: number; h: number }) {
  g.beginPath();
  if (k === 'circle') { g.ellipse(box.x + box.w / 2, box.y + box.h / 2, Math.max(0.1, box.w / 2), Math.max(0.1, box.h / 2), 0, 0, Math.PI * 2); return; }
  outline(k).forEach((p, i) => { const x = box.x + p.x * box.w, y = box.y + p.y * box.h; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.closePath();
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
