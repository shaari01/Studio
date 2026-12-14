// Cutting knife: splits the drawn elements a path crosses into independent pieces, each on its own layer.
import { Doc, Layer, Cmd, replaceLayerPixels } from './doc';
import { makeCanvas, ctx2d, freeCanvas } from './util';

interface P { x: number; y: number }

/**
 * Cut `layer` along `path` (document px). Every element the cut divides into two or more parts is split:
 * each part goes to a new layer right above, so it can be moved and scaled on its own. Returns the undoable
 * command, or null when the path did not divide anything.
 */
export function cutLayer(doc: Doc, layer: Layer, path: P[], width: number): { cmd: Cmd; pieces: Layer[] } | null {
  if (path.length < 2) return null;
  const W = doc.w, H = doc.h;
  // work only inside the path's bounds grown generously: elements reaching outside still need their whole body,
  // so the box is taken from the layer content that touches the path
  const full = layer.ctx.getImageData(0, 0, W, H);
  const A = full.data;
  const N = W * H;

  // barrier mask from the path
  const bc = makeCanvas(W, H), bg = ctx2d(bc, { willReadFrequently: true });
  bg.strokeStyle = '#000'; bg.lineWidth = Math.max(1.5, width); bg.lineCap = 'round'; bg.lineJoin = 'round';
  bg.beginPath(); path.forEach((p, i) => (i ? bg.lineTo(p.x, p.y) : bg.moveTo(p.x, p.y))); bg.stroke();
  const B = bg.getImageData(0, 0, W, H).data;
  freeCanvas(bc);

  const SOLID = 24;
  const elem = new Int32Array(N), piece = new Int32Array(N);
  const stack = new Int32Array(N);
  // label connected components (4-connectivity); `block` excludes barrier pixels
  const label = (out: Int32Array, block: boolean) => {
    let n = 0;
    const sizes: number[] = [0];
    for (let i = 0; i < N; i++) {
      if (out[i] || A[i * 4 + 3] < SOLID || (block && B[i * 4 + 3] > 0)) continue;
      n++; let sp = 0, cnt = 0;
      stack[sp++] = i; out[i] = n;
      while (sp) {
        const j = stack[--sp]; cnt++;
        const x = j % W;
        const nb = [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j - W, j + W];
        for (const k of nb) {
          if (k < 0 || k >= N || out[k] || A[k * 4 + 3] < SOLID || (block && B[k * 4 + 3] > 0)) continue;
          out[k] = n; stack[sp++] = k;
        }
      }
      sizes.push(cnt);
    }
    return sizes;
  };
  const esz = label(elem, false);
  const psz = label(piece, true);

  // pieces too small to matter (slivers along the cut) are dissolved and re-assigned below
  const minArea = Math.max(12, width * width * 2);
  for (let i = 0; i < N; i++) if (piece[i] && psz[piece[i]] < minArea) piece[i] = 0;

  // which element each surviving piece belongs to, and how many pieces each element has
  const pieceElem = new Int32Array(psz.length);
  for (let i = 0; i < N; i++) if (piece[i] && !pieceElem[piece[i]]) pieceElem[piece[i]] = elem[i];
  const count = new Int32Array(esz.length);
  for (let p = 1; p < psz.length; p++) if (psz[p] >= minArea && pieceElem[p]) count[pieceElem[p]]++;
  const splitPieces: number[] = [];
  for (let p = 1; p < psz.length; p++) if (psz[p] >= minArea && count[pieceElem[p]] >= 2) splitPieces.push(p);
  if (!splitPieces.length) return null;

  // every painted pixel not in a piece (the cut line itself, soft edges, slivers) joins its nearest piece
  let q = 0;
  const queue = stack; // reuse
  for (let i = 0; i < N; i++) if (piece[i]) queue[q++] = i;
  for (let h = 0; h < q; h++) {
    const j = queue[h], x = j % W, lab = piece[j];
    const nb = [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j - W, j + W];
    for (const k of nb) {
      if (k < 0 || k >= N || piece[k] || A[k * 4 + 3] === 0) continue;
      piece[k] = lab; queue[q++] = k;
    }
  }

  // make room: never exceed the layer budget
  const room = doc.maxLayers() - doc.layers.length;
  const take = splitPieces.slice(0, Math.max(0, room));
  if (take.length < 2 && take.length < splitPieces.length) return null;
  const takeSet = new Map<number, number>();
  take.forEach((p, i) => takeSet.set(p, i));

  const before = full;
  const rest = new ImageData(new Uint8ClampedArray(A), W, H);
  const outs = take.map(() => new ImageData(W, H));
  const R = rest.data;
  for (let i = 0; i < N; i++) {
    const k = takeSet.get(piece[i]);
    if (k === undefined) continue;
    const o = outs[k].data, i4 = i * 4;
    o[i4] = A[i4]; o[i4 + 1] = A[i4 + 1]; o[i4 + 2] = A[i4 + 2]; o[i4 + 3] = A[i4 + 3];
    R[i4 + 3] = 0;
  }
  let restEmpty = true;
  for (let i = 3; i < R.length; i += 4) if (R[i]) { restEmpty = false; break; }

  const pieces = outs.map((img) => { const l = new Layer(W, H); l.ctx.putImageData(img, 0, 0); l.opacity = layer.opacity; l.touch(); return l; });
  const idx0 = doc.indexOf(layer);
  const apply = () => {
    const i = doc.indexOf(layer);
    replaceLayerPixels(layer, rest);
    doc.layers.splice(i + 1, 0, ...pieces);
    if (restEmpty) doc.layers.splice(i, 1);
    doc.active = doc.indexOf(pieces[pieces.length - 1]);
    doc.emit('layers');
  };
  const revert = () => {
    for (const p of pieces) { const k = doc.indexOf(p); if (k >= 0) doc.layers.splice(k, 1); }
    if (doc.indexOf(layer) < 0) doc.layers.splice(idx0, 0, layer);
    replaceLayerPixels(layer, before);
    doc.active = doc.indexOf(layer);
    doc.emit('layers');
  };
  apply();
  return { cmd: { bytes: before.data.length * 2 + pieces.length * W * H * 4, undo: revert, redo: apply }, pieces };
}
