// Path conditioning for strokes, driven by one "rough ↔ smooth" level (0..1, 0.5 = the hand as it is).
//
//  smooth side · live:  a One-Euro filter (strong at slow speeds, light when the hand moves fast) and a
//                       Catmull-Rom spline, so the line follows the finger with almost no lag;
//               · lift:  the whole stroke is re-fitted with a zero-phase Gaussian over arc length, which
//                       removes tremor and zig-zags without lag and without shortening the line.
//  rough side:          a deterministic, arc-length driven wobble across the stroke plus width jitter, so
//                       the line comes out rough even when the hand moves smoothly.
import { clamp, lerp, rng } from './util';

export interface SPt { x: number; y: number; p: number; tilt: number; az: number; k?: number }
export interface SIn extends SPt { t: number }

export const smoothAmount = (level: number) => clamp((level - 0.5) / 0.5);
export const roughAmount = (level: number) => clamp((0.5 - level) / 0.5);

// ---------------------------------------------------------------- 1-D value noise (tileable, deterministic)
function noise1(seed: number) {
  const r = rng(seed), N = 512, t = new Float32Array(N);
  for (let i = 0; i < N; i++) t[i] = r() * 2 - 1;
  return (x: number) => {
    const i = Math.floor(x), f = x - i, a = t[((i % N) + N) % N], b = t[(((i + 1) % N) + N) % N];
    const s = f * f * (3 - 2 * f);
    return a + (b - a) * s;
  };
}

// ---------------------------------------------------------------- centripetal Catmull-Rom
export function catmull(p0: SPt, p1: SPt, p2: SPt, p3: SPt, step: number, out: (p: SPt) => void) {
  const d = (a: SPt, b: SPt) => Math.max(1e-4, Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y)));
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const n = Math.max(1, Math.ceil(len / step));
  for (let i = 1; i <= n; i++) {
    const u = i / n, t = t1 + (t2 - t1) * u;
    const ax = ((t1 - t) * p0.x + (t - t0) * p1.x) / (t1 - t0), ay = ((t1 - t) * p0.y + (t - t0) * p1.y) / (t1 - t0);
    const bx = ((t2 - t) * p1.x + (t - t1) * p2.x) / (t2 - t1), by = ((t2 - t) * p1.y + (t - t1) * p2.y) / (t2 - t1);
    const cx = ((t3 - t) * p2.x + (t - t2) * p3.x) / (t3 - t2), cy = ((t3 - t) * p2.y + (t - t2) * p3.y) / (t3 - t2);
    const dx = ((t2 - t) * ax + (t - t0) * bx) / (t2 - t0), dy = ((t2 - t) * ay + (t - t0) * by) / (t2 - t0);
    const ex = ((t3 - t) * bx + (t - t1) * cx) / (t3 - t1), ey = ((t3 - t) * by + (t - t1) * cy) / (t3 - t1);
    out({
      x: ((t2 - t) * dx + (t - t1) * ex) / (t2 - t1),
      y: ((t2 - t) * dy + (t - t1) * ey) / (t2 - t1),
      p: lerp(p1.p, p2.p, u), tilt: lerp(p1.tilt, p2.tilt, u), az: p2.az,
    });
  }
}

// ---------------------------------------------------------------- roughener
/** Displaces a dense polyline across its direction by arc-length noise. */
export class Roughener {
  private s = 0;
  private prev: SPt | null = null;
  private dir = 0;
  private n1: (x: number) => number;
  private n2: (x: number) => number;
  private n3: (x: number) => number;
  private amp: number;
  private wl: number;
  constructor(private rough: number, docPerScreen: number, size: number, seed = 7) {
    this.n1 = noise1(seed); this.n2 = noise1(seed + 11); this.n3 = noise1(seed + 23);
    this.amp = rough * Math.max(3.2 * docPerScreen, size * 0.38);
    this.wl = Math.max(7 * docPerScreen, size * 0.9);
  }
  apply(p: SPt): SPt {
    if (this.rough <= 0) return p;
    if (this.prev) {
      const dx = p.x - this.prev.x, dy = p.y - this.prev.y, L = Math.hypot(dx, dy);
      if (L > 1e-6) {
        this.s += L;
        const a = Math.atan2(dy, dx);
        let dd = a - this.dir; while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
        this.dir += dd * clamp(L / 4, 0.1, 1);
      }
    }
    this.prev = p;
    const u = this.s / this.wl;
    const off = this.amp * (0.62 * this.n1(u) + 0.38 * this.n2(u * 3.3));
    const nx = -Math.sin(this.dir), ny = Math.cos(this.dir);
    return { ...p, x: p.x + nx * off, y: p.y + ny * off, k: 1 + this.rough * 0.45 * this.n3(u * 2.1) };
  }
}

// ---------------------------------------------------------------- live path
/** One-Euro filter → Catmull-Rom → (rough) → dense output, as the finger moves. */
export class LivePath {
  private sm: number;
  private f: SIn | null = null;     // filtered state
  private dx = 0; private dy = 0;   // filtered velocity (screen px / ms)
  private lastRaw: SIn | null = null;
  private pts: SPt[] = [];
  private rough: Roughener;
  private step: number;
  constructor(level: number, private docPerScreen: number, size: number, private out: (p: SPt) => void) {
    this.sm = smoothAmount(level);
    this.rough = new Roughener(roughAmount(level), docPerScreen, size);
    this.step = Math.max(0.35, 1.1 * docPerScreen);
  }
  private emit(p: SPt) { this.out(this.rough.apply(p)); }
  private node(p: SPt) {
    const P = this.pts;
    const last = P[P.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 0.3 * this.docPerScreen) { last.p = p.p; return; }
    P.push(p);
    const n = P.length;
    if (n === 1) { this.emit(p); return; }
    if (n >= 3) catmull(P[n - 4] ?? P[n - 3], P[n - 3], P[n - 2], P[n - 1], this.step, (q) => this.emit(q));
    if (P.length > 6) P.splice(0, P.length - 6);
  }
  push(q: SIn) {
    if (!this.f) { this.f = { ...q }; this.lastRaw = q; this.node({ ...q }); return; }
    const dt = clamp(q.t - this.lastRaw!.t, 1, 50);
    const k = 1 / this.docPerScreen; // doc → screen px
    // velocity (screen px/ms), itself lightly filtered
    const vx = ((q.x - this.lastRaw!.x) * k) / dt, vy = ((q.y - this.lastRaw!.y) * k) / dt;
    const ad = alpha(1.2, dt);
    this.dx += (vx - this.dx) * ad; this.dy += (vy - this.dy) * ad;
    const speed = Math.hypot(this.dx, this.dy) * 1000; // px/s
    const minCut = lerp(14, 4.5, Math.pow(this.sm, 0.8)), beta = lerp(0.03, 0.007, this.sm);
    const a = alpha(minCut + beta * speed, dt);
    const f = this.f;
    f.x += (q.x - f.x) * a; f.y += (q.y - f.y) * a;
    f.p += (q.p - f.p) * Math.max(a, 0.4); f.tilt += (q.tilt - f.tilt) * 0.35; f.az = q.az;
    this.lastRaw = q;
    this.node({ x: f.x, y: f.y, p: f.p, tilt: f.tilt, az: f.az });
  }
  /** Run the line out to where the finger actually lifted. */
  finish() {
    if (!this.lastRaw || !this.f) return;
    const q = this.lastRaw;
    this.node({ x: q.x, y: q.y, p: this.f.p, tilt: q.tilt, az: q.az });
    const P = this.pts, n = P.length;
    if (n >= 2) catmull(P[n - 3] ?? P[n - 2], P[n - 2], P[n - 1], P[n - 1], this.step, (p) => this.emit(p));
  }
}
const alpha = (cutoffHz: number, dtMs: number) => { const tau = 1000 / (2 * Math.PI * cutoffHz); return 1 / (1 + tau / dtMs); };

// ---------------------------------------------------------------- final fit
/**
 * Zero-phase smoothing of a whole stroke: dense spline through the raw samples, resampled by
 * arc length, Gaussian-filtered with odd reflection so both ends stay exactly where they were.
 */
export function fitStroke(raw: SIn[], level: number, docPerScreen: number): SPt[] {
  const sm = smoothAmount(level);
  // de-duplicate
  const P: SPt[] = [];
  for (const q of raw) {
    const l = P[P.length - 1];
    if (l && Math.hypot(q.x - l.x, q.y - l.y) < 0.25 * docPerScreen) { l.p = Math.max(l.p, q.p); continue; }
    P.push({ x: q.x, y: q.y, p: q.p, tilt: q.tilt, az: q.az });
  }
  if (P.length < 3) return P;
  const step = Math.max(0.3, 1.0 * docPerScreen);
  const dense: SPt[] = [P[0]];
  for (let i = 1; i < P.length; i++) catmull(P[i - 2] ?? P[i - 1], P[i - 1], P[i], P[i + 1] ?? P[i], step, (q) => dense.push(q));
  // uniform resample by arc length
  const S: SPt[] = [dense[0]];
  let carry = 0; // distance from the last sample to the start of the current segment
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1], b = dense[i];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L <= 0) continue;
    let pos = step - carry;
    while (pos <= L) {
      const t = pos / L;
      S.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, p: lerp(a.p, b.p, t), tilt: lerp(a.tilt, b.tilt, t), az: b.az });
      pos += step;
    }
    carry = L - (pos - step);
  }
  const last = dense[dense.length - 1];
  if (Math.hypot(last.x - S[S.length - 1].x, last.y - S[S.length - 1].y) > step * 0.3) S.push(last);
  const n = S.length;
  const sigmaPx = Math.pow(sm, 1.25) * 24; // screen px
  const sig = sigmaPx / 1.0;
  if (sig < 0.6 || n < 4) return S;
  const R = Math.min(Math.ceil(sig * 3), n - 1);
  const w: number[] = [];
  for (let i = -R; i <= R; i++) w.push(Math.exp(-(i * i) / (2 * sig * sig)));
  const get = (i: number) => {
    // odd reflection around the end points keeps them fixed
    if (i < 0) { const m = S[Math.min(n - 1, -i)]; return { x: 2 * S[0].x - m.x, y: 2 * S[0].y - m.y }; }
    if (i >= n) { const m = S[Math.max(0, 2 * (n - 1) - i)]; return { x: 2 * S[n - 1].x - m.x, y: 2 * S[n - 1].y - m.y }; }
    return S[i];
  };
  const out: SPt[] = [];
  const Rp = Math.max(1, Math.round(R / 2));
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0, W = 0;
    for (let j = -R; j <= R; j++) { const q = get(i + j), k = w[j + R]; x += q.x * k; y += q.y * k; W += k; }
    let pp = 0, pw = 0;
    for (let j = -Rp; j <= Rp; j++) { const q = S[clamp(i + j, 0, n - 1)]; const k = w[j * 2 + R] ?? 0; pp += q.p * k; pw += k; }
    out.push({ x: x / W, y: y / W, p: pw ? pp / pw : S[i].p, tilt: S[i].tilt, az: S[i].az });
  }
  return out;
}
