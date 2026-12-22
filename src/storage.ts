// Autosave of the current artwork to IndexedDB (layers as PNG blobs).
import { Doc, Layer } from './doc';
import { DB_NAME, PREF } from './config';
import { createMedia, renderMedia, loadPeaks } from './media';
import { freeOf, renderObj } from './free';

const DB = DB_NAME, V = 1;
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, V);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
let dbp: Promise<IDBDatabase> | null = null;
const db = () => (dbp ??= open());

async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('kv', mode), s = t.objectStore('kv');
    const r = f(s);
    t.oncomplete = () => res(r ? (r as IDBRequest<T>).result : undefined);
    t.onerror = () => rej(t.error);
  });
}
const put = (k: string, v: unknown) => tx('readwrite', (s) => { s.put(v, k); });
const get = <T>(k: string) => tx<T>('readonly', (s) => s.get(k) as IDBRequest<T>);

interface Meta {
  w: number; h: number; bgColor: string; bgVisible: boolean; active: number;
  layers: { key: string; visible: boolean; locked: boolean; opacity: number; name?: string; kind?: string; hue?: number; text?: import('./text').TextSpec;
    media?: { kind: import('./media').MediaKind; m: number[]; w: number; h: number; color?: { r: number; g: number; b: number }; q?: { x: number; y: number }[] };
    table?: import('./inserts').TableSpec;
    /** a picture kept whole: its own pixels under `okey`, and its place */
    obj?: { okey: string; m: number[] } }[];
}

const saved = new Map<Layer, { key: string; version: number }>();
const savedObj = new Map<HTMLCanvasElement, string>();
let saving = false;
let keySeq = Date.now();

export async function saveDoc(doc: Doc) {
  if (saving) return;
  saving = true;
  try {
    const live = new Set<string>();
    const metaLayers: Meta['layers'] = [];
    for (const l of doc.layers) {
      let s = saved.get(l);
      if (l.media) {
        // a video or sound keeps its own file; its picture on the paper is rebuilt from it
        if (!s || !s.key.startsWith('M')) {
          const key = 'M' + keySeq++;
          await put(key, l.media.blob);
          s = { key, version: l.version };
          saved.set(l, s);
        }
        live.add(s.key);
        const m = l.media.m;
        metaLayers.push({ key: s.key, visible: l.visible, locked: l.locked, opacity: l.opacity, name: l.name, kind: l.kind, hue: l.hue, media: { kind: l.media.kind, m: [m.a, m.b, m.c, m.d, m.e, m.f], w: l.media.w, h: l.media.h, color: l.media.color, q: l.media.q } });
        continue;
      }
      if (!s || s.version !== l.version || l.canvas.width !== doc.w) {
        const blob: Blob | null = await new Promise((r) => l.canvas.toBlob(r, 'image/png'));
        if (!blob) continue;
        const key = 'L' + keySeq++;
        await put(key, blob);
        if (s) await tx('readwrite', (st) => { st.delete(s!.key); });
        s = { key, version: l.version };
        saved.set(l, s);
      }
      live.add(s.key);
      let obj: Meta['layers'][number]['obj'];
      if (freeOf(l) === 'obj') {
        const o = l.obj!;
        let okey = savedObj.get(o.src);
        if (!okey) {
          const blob: Blob | null = await new Promise((r) => o.src.toBlob(r, 'image/png'));
          if (blob) { okey = 'L' + keySeq++; await put(okey, blob); savedObj.set(o.src, okey); }
        }
        if (okey) { live.add(okey); obj = { okey, m: [o.m.a, o.m.b, o.m.c, o.m.d, o.m.e, o.m.f] }; }
      }
      metaLayers.push({ key: s.key, visible: l.visible, locked: l.locked, opacity: l.opacity, name: l.name, kind: l.kind, hue: l.hue, text: freeOf(l) === 'text' ? l.text : undefined, obj, table: obj ? l.table : undefined });
    }
    const meta: Meta = { w: doc.w, h: doc.h, bgColor: doc.bgColor, bgVisible: doc.bgVisible, active: doc.active, layers: metaLayers };
    await put('meta', meta);
    // drop blobs of deleted layers
    const keys = (await tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys())) ?? [];
    const stale = keys.filter((k) => typeof k === 'string' && (k.startsWith('L') || k.startsWith('M')) && !live.has(k));
    if (stale.length) await tx('readwrite', (s) => { stale.forEach((k) => s.delete(k)); });
  } catch (e) {
    console.warn('autosave failed', e);
  } finally {
    saving = false;
  }
}

export async function loadDoc(): Promise<Doc | null> {
  try {
    const meta = await get<Meta>('meta');
    if (!meta || !meta.w) return null;
    const doc = new Doc(meta.w, meta.h);
    doc.bgColor = meta.bgColor; doc.bgVisible = meta.bgVisible;
    for (const m of meta.layers) {
      const l = new Layer(meta.w, meta.h);
      l.visible = m.visible; l.locked = m.locked; l.opacity = m.opacity ?? 1;
      if (m.name) l.name = m.name;
      if (m.kind) l.kind = m.kind;
      if (typeof m.hue === 'number') l.hue = m.hue;
      if (m.text) l.text = m.text;
      const blob = await get<Blob>(m.key);
      if (blob && m.media) {
        try {
          const md = await createMedia(m.media.kind, blob);
          md.m = new DOMMatrix(m.media.m); md.w = m.media.w; md.h = m.media.h; md.color = m.media.color; if (m.media.q) md.q = m.media.q;
          l.media = md;
          if (md.kind === 'audio') loadPeaks(md);
          renderMedia(l);
        } catch { /* unplayable file: keep an empty layer */ }
      } else if (blob) {
        const bmp = await createImageBitmap(blob);
        l.ctx.drawImage(bmp, 0, 0);
        bmp.close?.();
        if (m.text) l.drawnAt = l.version;
        const ob = m.obj && await get<Blob>(m.obj.okey);
        if (ob) {
          const b2 = await createImageBitmap(ob), c = document.createElement('canvas');
          c.width = b2.width; c.height = b2.height; c.getContext('2d')!.drawImage(b2, 0, 0); b2.close?.();
          l.obj = { src: c, m: new DOMMatrix(m.obj!.m) }; renderObj(l);
          if (m.table) l.table = m.table;
          savedObj.set(c, m.obj!.okey);
        }
      }
      saved.set(l, { key: m.key, version: l.version });
      doc.layers.push(l);
    }
    if (!doc.layers.length) doc.newLayer(0);
    doc.active = Math.min(Math.max(-1, meta.active), doc.layers.length - 1);
    return doc;
  } catch (e) {
    console.warn('restore failed', e);
    return null;
  }
}

// small UI preferences
export const prefs = {
  load<T>(k: string, d: T): T { try { const v = localStorage.getItem(PREF + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  save(k: string, v: unknown) { try { localStorage.setItem(PREF + k, JSON.stringify(v)); } catch { /* quota */ } },
};
