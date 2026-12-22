// Free distortion of a layer: the box of its content is mapped onto any four-cornered shape.
// Parallelograms are drawn with one affine transform; other shapes with a perspective mesh of small triangles.
import { Rect } from './util';

export interface P { x: number; y: number }

export const boxCorners = (b: Rect): P[] => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];

export function isAffine(q: P[]) {
  return Math.hypot(q[0].x + q[2].x - q[1].x - q[3].x, q[0].y + q[2].y - q[1].y - q[3].y) < 0.5;
}
/** Affine map of box b onto q (uses q0, q1, q3). */
export function affineOf(b: Rect, q: P[]) {
  const ax = (q[1].x - q[0].x) / b.w, ay = (q[1].y - q[0].y) / b.w;
  const cx = (q[3].x - q[0].x) / b.h, cy = (q[3].y - q[0].y) / b.h;
  return new DOMMatrix([ax, ay, cx, cy, q[0].x - ax * b.x - cx * b.y, q[0].y - ay * b.x - cy * b.y]);
}

/** Projective map of the unit square onto quad q (Heckbert). */
export function homography(q: P[]) {
  const [p0, p1, p2, p3] = q;
  const sx = p0.x - p1.x + p2.x - p3.x, sy = p0.y - p1.y + p2.y - p3.y;
  let a, b, c, d, e, f, g, h;
  if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) {
    a = p1.x - p0.x; b = p2.x - p1.x; c = p0.x; d = p1.y - p0.y; e = p2.y - p1.y; f = p0.y; g = 0; h = 0;
  } else {
    const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dy1 = p1.y - p2.y, dy2 = p3.y - p2.y;
    const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
    g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den;
    a = p1.x - p0.x + g * p1.x; b = p3.x - p0.x + h * p3.x; c = p0.x;
    d = p1.y - p0.y + g * p1.y; e = p3.y - p0.y + h * p3.y; f = p0.y;
  }
  return (u: number, v: number): P => {
    const w = g * u + h * v + 1;
    return { x: (a * u + b * v + c) / w, y: (d * u + e * v + f) / w };
  };
}

function triAffine(s: P[], d: P[]) {
  // solve the affine map taking triangle s onto triangle d
  const [s0, s1, s2] = s, [d0, d1, d2] = d;
  const den = (s1.x - s0.x) * (s2.y - s0.y) - (s2.x - s0.x) * (s1.y - s0.y) || 1e-9;
  const a = ((d1.x - d0.x) * (s2.y - s0.y) - (d2.x - d0.x) * (s1.y - s0.y)) / den;
  const c = ((d2.x - d0.x) * (s1.x - s0.x) - (d1.x - d0.x) * (s2.x - s0.x)) / den;
  const b = ((d1.y - d0.y) * (s2.y - s0.y) - (d2.y - d0.y) * (s1.y - s0.y)) / den;
  const dd = ((d2.y - d0.y) * (s1.x - s0.x) - (d1.y - d0.y) * (s2.x - s0.x)) / den;
  return [a, b, c, dd, d0.x - a * s0.x - c * s0.y, d0.y - b * s0.x - dd * s0.y];
}

/**
 * Draw src (document-sized) with its box b mapped onto quad q, into g whose current transform maps document
 * px to the target. n = mesh cells per side.
 */
export function drawQuad(g: CanvasRenderingContext2D, src: CanvasImageSource, b: Rect, q: P[], n: number) {
  if (isAffine(q)) {
    g.save(); g.transform(...(m2a(affineOf(b, q)))); g.drawImage(src, 0, 0); g.restore();
    return;
  }
  const H = homography(q), base = g.getTransform();
  const sc = Math.sqrt(Math.abs(base.a * base.d - base.b * base.c)) || 1, grow = 0.7 / sc;
  const S = (i: number, j: number): P => ({ x: b.x + (b.w * i) / n, y: b.y + (b.h * j) / n });
  const D: P[][] = [];
  for (let j = 0; j <= n; j++) { D.push([]); for (let i = 0; i <= n; i++) D[j].push(H(i / n, j / n)); }
  const tri = (s: P[], d: P[]) => {
    const cx = (d[0].x + d[1].x + d[2].x) / 3, cy = (d[0].y + d[1].y + d[2].y) / 3;
    g.save();
    g.beginPath();
    d.forEach((p, k) => {
      const dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1;
      const x = p.x + (dx / l) * grow, y = p.y + (dy / l) * grow;
      k ? g.lineTo(x, y) : g.moveTo(x, y);
    });
    g.closePath(); g.clip();
    const m = triAffine(s, d);
    g.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    const x0 = Math.floor(Math.min(s[0].x, s[1].x, s[2].x)) - 2, y0 = Math.floor(Math.min(s[0].y, s[1].y, s[2].y)) - 2;
    const x1 = Math.ceil(Math.max(s[0].x, s[1].x, s[2].x)) + 2, y1 = Math.ceil(Math.max(s[0].y, s[1].y, s[2].y)) + 2;
    const sw = (src as HTMLCanvasElement).width, sh = (src as HTMLCanvasElement).height;
    const X0 = Math.max(0, x0), Y0 = Math.max(0, y0), X1 = Math.min(sw, x1), Y1 = Math.min(sh, y1);
    if (X1 > X0 && Y1 > Y0) g.drawImage(src, X0, Y0, X1 - X0, Y1 - Y0, X0, Y0, X1 - X0, Y1 - Y0);
    g.restore();
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const s00 = S(i, j), s10 = S(i + 1, j), s11 = S(i + 1, j + 1), s01 = S(i, j + 1);
    tri([s00, s10, s11], [D[j][i], D[j][i + 1], D[j + 1][i + 1]]);
    tri([s00, s11, s01], [D[j][i], D[j + 1][i + 1], D[j + 1][i]]);
  }
}
const m2a = (m: DOMMatrix): [number, number, number, number, number, number] => [m.a, m.b, m.c, m.d, m.e, m.f];

export function inQuad(q: P[], x: number, y: number) {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    if (c !== 0) { if (s === 0) s = Math.sign(c); else if (Math.sign(c) !== s) return false; }
  }
  return true;
}

/** The projective map of the unit square onto q as a 3×3 matrix (rows), and its inverse: a point of q → (u, v). */
function homMat(q: P[]) {
  const [p0, p1, p2, p3] = q;
  const sx = p0.x - p1.x + p2.x - p3.x, sy = p0.y - p1.y + p2.y - p3.y;
  let a, b, c, d, e, f, g, h;
  if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) {
    a = p1.x - p0.x; b = p3.x - p0.x; c = p0.x; d = p1.y - p0.y; e = p3.y - p0.y; f = p0.y; g = 0; h = 0;
  } else {
    const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dy1 = p1.y - p2.y, dy2 = p3.y - p2.y;
    const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
    g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den;
    a = p1.x - p0.x + g * p1.x; b = p3.x - p0.x + h * p3.x; c = p0.x;
    d = p1.y - p0.y + g * p1.y; e = p3.y - p0.y + h * p3.y; f = p0.y;
  }
  return [a, b, c, d, e, f, g, h, 1];
}
export function unitOf(q: P[]) {
  const [a, b, c, d, e, f, g, h, i] = homMat(q);
  const A = e * i - f * h, B = c * h - b * i, C = b * f - c * e;
  const D = f * g - d * i, E = a * i - c * g, F = c * d - a * f;
  const G = d * h - e * g, Hh = b * g - a * h, I = a * e - b * d;
  return (x: number, y: number): P => { const w = G * x + Hh * y + I; return { x: (A * x + B * y + C) / w, y: (D * x + E * y + F) / w }; };
}
