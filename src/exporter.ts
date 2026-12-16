// PNG / JPG / layered PSD / PDF export, shared via Web Share on phones, downloaded on laptops.
import { Doc } from './doc';
import { makeCanvas, ctx2d, isTouchDevice } from './util';

export function flatten(doc: Doc, forceBg = false) {
  const c = makeCanvas(doc.w, doc.h), g = ctx2d(c);
  if (doc.bgVisible || forceBg) { g.fillStyle = doc.bgVisible ? doc.bgColor : '#ffffff'; g.fillRect(0, 0, doc.w, doc.h); }
  for (const l of doc.layers) if (l.visible) { g.globalAlpha = l.opacity; g.drawImage(l.canvas, 0, 0); }
  return c;
}
const toBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), type, q));

function stamp() {
  const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export async function makePng(doc: Doc) {
  return new File([await toBlob(flatten(doc), 'image/png')], `art-${stamp()}.png`, { type: 'image/png' });
}
export async function makeJpg(doc: Doc) {
  return new File([await toBlob(flatten(doc, true), 'image/jpeg', 0.95)], `art-${stamp()}.jpg`, { type: 'image/jpeg' });
}

export async function makePsd(doc: Doc) {
  const { writePsd } = await import('ag-psd');
  const bg = makeCanvas(doc.w, doc.h), g = ctx2d(bg);
  g.fillStyle = doc.bgColor; g.fillRect(0, 0, doc.w, doc.h);
  const children: any[] = [{ name: 'Background', canvas: bg, hidden: !doc.bgVisible, top: 0, left: 0 }];
  doc.layers.forEach((l, i) => children.push({ name: l.name || `Layer ${i + 1}`, canvas: l.canvas, hidden: !l.visible, opacity: l.opacity, transparencyProtected: l.locked, top: 0, left: 0 }));
  const buf = writePsd({ width: doc.w, height: doc.h, children, canvas: flatten(doc) } as any, { generateThumbnail: false });
  return new File([buf], `art-${stamp()}.psd`, { type: 'image/vnd.adobe.photoshop' });
}

export async function makePdf(doc: Doc) {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([doc.w, doc.h]);
  const opaque = doc.bgVisible;
  const blob = await toBlob(flatten(doc), opaque ? 'image/jpeg' : 'image/png', 0.95);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const img = opaque ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
  page.drawImage(img, { x: 0, y: 0, width: doc.w, height: doc.h });
  const out = await pdf.save();
  return new File([out as BlobPart], `art-${stamp()}.pdf`, { type: 'application/pdf' });
}

/** Can this device hand the file to other apps (phones and tablets)? */
export const canShareFile = (file: File) => isTouchDevice() && !!(navigator as any).canShare?.({ files: [file] });
/** Keep the file on the device: the Downloads folder, where the gallery and the files app see it. */
export function saveToDevice(file: File) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
/** Returns 'done', or 'retry' when the browser needs a fresh tap to open the share sheet. */
export async function deliver(file: File, share = true): Promise<'done' | 'retry'> {
  const nav = navigator as any;
  if (share && isTouchDevice() && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] });
      return 'done';
    } catch (e: any) {
      if (e?.name === 'AbortError') return 'done';
      if (e?.name === 'NotAllowedError') return 'retry';
    }
  }
  saveToDevice(file);
  return 'done';
}
