// Perspective for a playing video, a moving picture or a sound (orders v8, ch. 5): each frame is laid onto its four
// corners by the graphics card, with the perspective-correct mapping, in one draw. Where WebGL is missing the caller
// falls back to the mesh of small triangles (warp.ts).
import { P } from './warp';

let cv: HTMLCanvasElement | null = null, gl: WebGLRenderingContext | null = null, failed = false;
let prog: WebGLProgram | null = null, buf: WebGLBuffer | null = null, tex: WebGLTexture | null = null;
let aPos = -1, aUvq = -1;

function setup(): boolean {
  if (gl) return true;
  if (failed) return false;
  try {
    cv = document.createElement('canvas');
    gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true }) as WebGLRenderingContext | null;
    if (!gl) throw 0;
    const sh = (type: number, src: string) => { const s = gl!.createShader(type)!; gl!.shaderSource(s, src); gl!.compileShader(s); if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) throw 0; return s; };
    prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; attribute vec3 t; varying vec3 v; void main(){ v = t; gl_Position = vec4(p, 0.0, 1.0); }'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec3 v; uniform sampler2D s; void main(){ gl_FragColor = texture2D(s, v.xy / v.z); }'));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw 0;
    aPos = gl.getAttribLocation(prog, 'p'); aUvq = gl.getAttribLocation(prog, 't');
    buf = gl.createBuffer(); tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; failed = false; });
    return true;
  } catch {
    failed = true; gl = null;
    return false;
  }
}

/**
 * Draw `src` (its whole picture) onto the quad q, given in the pixels of g's canvas. Returns false when it cannot
 * (no WebGL, a quad turned inside out), and the caller draws it another way.
 */
export function glWarp(g: CanvasRenderingContext2D, src: TexImageSource, q: P[]): boolean {
  // the diagonals meet inside a proper quad; how far each corner lies from that point gives its perspective weight
  const [a, b, c, d] = q;
  const den = (c.x - a.x) * (d.y - b.y) - (c.y - a.y) * (d.x - b.x);
  if (Math.abs(den) < 1e-6) return false;
  const t = ((b.x - a.x) * (d.y - b.y) - (b.y - a.y) * (d.x - b.x)) / den;
  const u = ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / den;
  if (!(t > 0 && t < 1 && u > 0 && u < 1)) return false;
  const W = g.canvas.width, H = g.canvas.height;
  let x0 = Math.floor(Math.min(a.x, b.x, c.x, d.x)), y0 = Math.floor(Math.min(a.y, b.y, c.y, d.y));
  let x1 = Math.ceil(Math.max(a.x, b.x, c.x, d.x)), y1 = Math.ceil(Math.max(a.y, b.y, c.y, d.y));
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1);
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0) return true; // off the screen: nothing to draw
  if (w > 4096 || h > 4096 || !setup()) return false;
  const ix = { x: a.x + t * (c.x - a.x), y: a.y + t * (c.y - a.y) };
  const dist = q.map((p) => Math.hypot(p.x - ix.x, p.y - ix.y));
  const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const v: number[] = [];
  for (const i of [0, 1, 2, 0, 2, 3]) {
    const k = (dist[i] + dist[(i + 2) % 4]) / (dist[(i + 2) % 4] || 1e-6);
    v.push(((q[i].x - x0) / w) * 2 - 1, 1 - ((q[i].y - y0) / h) * 2, uv[i][0] * k, uv[i][1] * k, k);
  }
  const G = gl!;
  if (cv!.width !== w || cv!.height !== h) { cv!.width = w; cv!.height = h; }
  G.viewport(0, 0, w, h);
  G.clearColor(0, 0, 0, 0); G.clear(G.COLOR_BUFFER_BIT);
  G.useProgram(prog);
  G.bindTexture(G.TEXTURE_2D, tex);
  try { G.texImage2D(G.TEXTURE_2D, 0, G.RGBA, G.RGBA, G.UNSIGNED_BYTE, src); } catch { return false; }
  G.bindBuffer(G.ARRAY_BUFFER, buf);
  G.bufferData(G.ARRAY_BUFFER, new Float32Array(v), G.STREAM_DRAW);
  G.enableVertexAttribArray(aPos); G.vertexAttribPointer(aPos, 2, G.FLOAT, false, 20, 0);
  G.enableVertexAttribArray(aUvq); G.vertexAttribPointer(aUvq, 3, G.FLOAT, false, 20, 8);
  G.drawArrays(G.TRIANGLES, 0, 6);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(cv!, x0, y0);
  g.restore();
  return true;
}
