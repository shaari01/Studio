// The roller as a pattern brush (the artist's note, after Illustrator's Pattern Brush): the finger's path is smoothed
// (Catmull-Rom), laid out again at even steps along its length, and every unit is bent along it on a band as wide as
// the size handle, drawn through a mesh of triangles (WebGL, or clipped affine triangles where WebGL is missing).
// Smooth: the units touch and are stretched a little to fill the whole path; rough: a gap between them.
type Pt = { x: number; y: number };

export interface Rect4 { x: number; y: number; w: number; h: number }

const STEP = 2;          // the even step along the path, in the picture's pixels
const MIN_SLICES = 24;   // every unit is cut into at least this many slices along its length

/** The path, even-stepped: its points, the unit normal at each (the unit's "down"), and its length. */
export interface Band { x: Float32Array; y: Float32Array; nx: Float32Array; ny: Float32Array; n: number; len: number }

function catmull(pts: Pt[]): Pt[] {
  if (pts.length < 3) return pts.slice();
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const seg = Math.hypot(p2.x - p1.x, p2.y - p1.y), k = Math.max(1, Math.ceil(seg / 1.5));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function resample(xs: number[], ys: number[], step: number): [number[], number[]] {
  const ox = [xs[0]], oy = [ys[0]];
  let carry = 0;
  for (let i = 1; i < xs.length; i++) {
    const ax = xs[i - 1], ay = ys[i - 1], dx = xs[i] - ax, dy = ys[i] - ay, d = Math.hypot(dx, dy);
    if (d < 1e-9) continue;
    let s = step - carry;
    while (s <= d) { ox.push(ax + (dx * s) / d); oy.push(ay + (dy * s) / d); s += step; }
    carry = d - (s - step);
  }
  const lx = xs[xs.length - 1], ly = ys[ys.length - 1];
  if (Math.hypot(lx - ox[ox.length - 1], ly - oy[oy.length - 1]) > step * 0.25) { ox.push(lx); oy.push(ly); }
  return [ox, oy];
}

/** The smallest radius of curvature over a window of w steps around each point (a short window reads noise as turns). */
function tightBends(xs: number[], ys: number[], hw: number, w: number): boolean[] {
  const n = xs.length, bad = new Array<boolean>(n).fill(false);
  for (let i = 1; i < n - 1; i++) {
    // near the ends the window is cut short, so a hook at the start or the end is caught too
    const ia = Math.max(0, i - w), ic = Math.min(n - 1, i + w);
    const ax = xs[ia], ay = ys[ia], bx = xs[i], by = ys[i], cx = xs[ic], cy = ys[ic];
    const a = Math.hypot(bx - cx, by - cy), b = Math.hypot(ax - cx, ay - cy), c = Math.hypot(ax - bx, ay - by);
    const cross = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    const R = cross < 1e-9 ? Infinity : (a * b * c) / (2 * cross);
    if (R < hw * 1.5) bad[i] = true;
  }
  return bad;
}

/**
 * The path from the finger's points, ready for a band `2·hw` wide: smoothed, even-stepped, and eased at sharp turns
 * until no bend is tighter than half the band (else the inner edge would fold over itself).
 */
export function buildBand(raw: Pt[], hw: number): Band | null {
  const pts: Pt[] = [];
  for (const p of raw) { const q = pts[pts.length - 1]; if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 0.75) pts.push(p); }
  if (pts.length < 2) return null;
  const dense = catmull(pts);
  let [xs, ys] = resample(dense.map((p) => p.x), dense.map((p) => p.y), STEP);
  if (xs.length < 3) { xs = [pts[0].x, pts[pts.length - 1].x]; ys = [pts[0].y, pts[pts.length - 1].y]; [xs, ys] = resample(xs, ys, STEP); }
  // ease the sharp turns: smooth where a bend is too tight (and a little around it), keep the ends where they are
  const w = Math.max(2, Math.min(8, Math.round(hw / STEP / 5)));
  for (let it = 0; it < 160 && xs.length > 4; it++) {
    const bad = tightBends(xs, ys, hw, w);
    if (!bad.some(Boolean)) break;
    // a moving average as wide as the band, over the turn and as far again on each side: a wide turn eases in a few
    // rounds where a three-point average would need thousands
    const n = xs.length, rr = Math.max(2, Math.round(hw / STEP));
    // how far each point lies from the nearest tight bend: full easing within rr of it, fading out by 3·rr, so the
    // eased stretch joins the rest of the line without a kink
    const dist = new Float64Array(n).fill(Infinity);
    for (let i = 0, last = -Infinity; i < n; i++) { if (bad[i]) last = i; dist[i] = i - last; }
    for (let i = n - 1, last = Infinity; i >= 0; i--) { if (bad[i]) last = i; dist[i] = Math.min(dist[i], last - i); }
    const sx = new Float64Array(n + 1), sy = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) { sx[i + 1] = sx[i] + xs[i]; sy[i + 1] = sy[i] + ys[i]; }
    const nx = xs.slice(), ny = ys.slice();
    for (let i = 1; i < n - 1; i++) {
      const t = dist[i] <= rr ? 1 : dist[i] >= 3 * rr ? 0 : 1 - (dist[i] - rr) / (2 * rr);
      if (t <= 0) continue;
      const k = t * t * (3 - 2 * t);
      // the window shrinks near the ends so the line still starts and ends where the finger did
      const r = Math.min(rr, i, n - 1 - i), a = i - r, b = i + r + 1;
      nx[i] = xs[i] + ((sx[b] - sx[a]) / (b - a) - xs[i]) * k; ny[i] = ys[i] + ((sy[b] - sy[a]) / (b - a) - ys[i]) * k;
    }
    xs = nx; ys = ny;
    [xs, ys] = resample(xs, ys, STEP);
  }
  const n = xs.length;
  if (n < 2) return null;
  const X = new Float32Array(xs), Y = new Float32Array(ys), NX = new Float32Array(n), NY = new Float32Array(n);
  let len = 0;
  for (let i = 1; i < n; i++) len += Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    let tx = X[b] - X[a], ty = Y[b] - Y[a];
    const d = Math.hypot(tx, ty) || 1; tx /= d; ty /= d;
    // the picture's "down" (its y axis) to the right of the way the line goes, as a turned picture would have it
    NX[i] = -ty; NY[i] = tx;
  }
  return { x: X, y: Y, nx: NX, ny: NY, n, len };
}

/** Position and normal at arc length s (the band's points are STEP apart). */
function at(b: Band, s: number): [number, number, number, number] {
  const f = Math.max(0, Math.min(b.n - 1, s / STEP)), i = Math.min(b.n - 2, Math.floor(f)), t = f - i;
  const x = b.x[i] + (b.x[i + 1] - b.x[i]) * t, y = b.y[i] + (b.y[i + 1] - b.y[i]) * t;
  let nx = b.nx[i] + (b.nx[i + 1] - b.nx[i]) * t, ny = b.ny[i] + (b.ny[i + 1] - b.ny[i]) * t;
  const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
  return [x, y, nx, ny];
}

/**
 * The triangles of the units along the band: positions (x,y) and texture coordinates (u,v), six vertices per slice.
 * `unitLen` is a unit's length along the path at the band's width; `gapK` the gap between units in unit lengths.
 * `fit`: stretch the units a little so a whole number of them fills the path (the stroke's last word); while the
 * finger is still moving only the whole units so far are shown, unstretched, so nothing slides under the finger.
 */
export function bandMesh(b: Band, hw: number, unitLen: number, gapK: number, fit: boolean): Float32Array | null {
  const L = b.len, gap = unitLen * gapK, period = unitLen + gap;
  let n: number, ul = unitLen, g = gap;
  if (fit) {
    n = Math.max(1, Math.round((L + gap) / period));
    const k = L / (n * unitLen + (n - 1) * gap);
    ul = unitLen * k; g = gap * k;
  } else {
    n = Math.floor((L + gap) / period);
  }
  if (n < 1) return null;
  const M = Math.max(MIN_SLICES, Math.ceil(ul / 3));
  const out = new Float32Array(n * M * 6 * 4);
  let o = 0;
  for (let u = 0; u < n; u++) {
    const s0 = u * (ul + g);
    let prev = at(b, s0);
    for (let j = 1; j <= M; j++) {
      const cur = at(b, s0 + (ul * j) / M);
      const u0 = (j - 1) / M, u1 = j / M;
      const [ax, ay, anx, any] = prev, [bx, by, bnx, bny] = cur;
      // top edge (v = 0) to the left of the way, bottom (v = 1) to the right
      const tlx = ax - anx * hw, tly = ay - any * hw, blx = ax + anx * hw, bly = ay + any * hw;
      const trx = bx - bnx * hw, try_ = by - bny * hw, brx = bx + bnx * hw, bry = by + bny * hw;
      const v = [tlx, tly, u0, 0, trx, try_, u1, 0, brx, bry, u1, 1, tlx, tly, u0, 0, brx, bry, u1, 1, blx, bly, u0, 1];
      for (let k = 0; k < 24; k++) out[o++] = v[k];
      prev = cur;
    }
  }
  return out;
}

export function meshBox(m: Float32Array, pad: number): Rect4 {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < m.length; i += 4) { const x = m[i], y = m[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  x0 = Math.floor(x0 - pad); y0 = Math.floor(y0 - pad);
  return { x: x0, y: y0, w: Math.ceil(x1 + pad) - x0, h: Math.ceil(y1 + pad) - y0 };
}

// ---------------------------------------------------------------- drawing
let cv: HTMLCanvasElement | null = null, gl: WebGLRenderingContext | null = null, failed = false;
let prog: WebGLProgram | null = null, vbuf: WebGLBuffer | null = null, tex: WebGLTexture | null = null, texOf: HTMLCanvasElement | null = null;
let aPos = -1, aUv = -1, uView: WebGLUniformLocation | null = null;

function setup(): boolean {
  if (gl) return true;
  if (failed) return false;
  try {
    cv = document.createElement('canvas');
    gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true, preserveDrawingBuffer: true }) as WebGLRenderingContext | null;
    if (!gl) throw 0;
    const sh = (type: number, src: string) => { const s = gl!.createShader(type)!; gl!.shaderSource(s, src); gl!.compileShader(s); if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) throw 0; return s; };
    prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; attribute vec2 t; uniform vec4 view; varying vec2 v; void main(){ v = t; vec2 q = (p - view.xy) / view.zw * 2.0 - 1.0; gl_Position = vec4(q.x, -q.y, 0.0, 1.0); }'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec2 v; uniform sampler2D s; void main(){ gl_FragColor = texture2D(s, v); }'));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw 0;
    aPos = gl.getAttribLocation(prog, 'p'); aUv = gl.getAttribLocation(prog, 't'); uView = gl.getUniformLocation(prog, 'view');
    vbuf = gl.createBuffer(); tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; texOf = null; failed = false; });
    return true;
  } catch {
    failed = true; gl = null;
    return false;
  }
}

function drawGL(g: CanvasRenderingContext2D, unit: HTMLCanvasElement, m: Float32Array, r: Rect4): boolean {
  if (r.w > 4096 || r.h > 4096 || !setup() || !gl || !cv) return false;
  if (cv.width !== r.w || cv.height !== r.h) { cv.width = r.w; cv.height = r.h; }
  gl.viewport(0, 0, r.w, r.h);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(prog);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  // the unit in the colour in hand goes up to the graphics card once per colour, not every frame
  if (texOf !== unit) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, unit); texOf = unit; }
  gl.bindBuffer(gl.ARRAY_BUFFER, vbuf);
  gl.bufferData(gl.ARRAY_BUFFER, m, gl.STREAM_DRAW);
  gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(aUv); gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);
  gl.uniform4f(uView, r.x, r.y, r.w, r.h);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArrays(gl.TRIANGLES, 0, m.length / 4);
  if (gl.isContextLost()) return false;
  g.drawImage(cv, r.x, r.y);
  return true;
}

/** Where WebGL is missing: each triangle clipped and drawn with the affine map that takes the picture onto it. */
function draw2D(g: CanvasRenderingContext2D, unit: HTMLCanvasElement, m: Float32Array) {
  const W = unit.width, H = unit.height;
  for (let i = 0; i < m.length; i += 12) {
    const x0 = m[i], y0 = m[i + 1], u0 = m[i + 2] * W, v0 = m[i + 3] * H;
    const x1 = m[i + 4], y1 = m[i + 5], u1 = m[i + 6] * W, v1 = m[i + 7] * H;
    const x2 = m[i + 8], y2 = m[i + 9], u2 = m[i + 10] * W, v2 = m[i + 11] * H;
    const den = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
    if (Math.abs(den) < 1e-9) continue;
    const a = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / den, c = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / den;
    const b = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / den, d = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / den;
    const e = x0 - a * u0 - c * v0, f = y0 - b * u0 - d * v0;
    // the triangle grown by half a pixel, so its neighbours meet without a hairline between them
    const cx = (x0 + x1 + x2) / 3, cy = (y0 + y1 + y2) / 3, grow = (x: number, y: number): [number, number] => { const dx = x - cx, dy = y - cy, l = Math.hypot(dx, dy) || 1; return [x + (dx / l) * 0.6, y + (dy / l) * 0.6]; };
    const [p0x, p0y] = grow(x0, y0), [p1x, p1y] = grow(x1, y1), [p2x, p2y] = grow(x2, y2);
    g.save();
    g.beginPath(); g.moveTo(p0x, p0y); g.lineTo(p1x, p1y); g.lineTo(p2x, p2y); g.closePath(); g.clip();
    g.transform(a, b, c, d, e, f);
    g.drawImage(unit, 0, 0);
    g.restore();
  }
}

/** Draw the band's mesh with the unit's picture into g; returns the box it may have touched. */
export function drawBand(g: CanvasRenderingContext2D, unit: HTMLCanvasElement, m: Float32Array): Rect4 {
  const r = meshBox(m, 2);
  if (!drawGL(g, unit, m, r)) draw2D(g, unit, m);
  return r;
}
