// Arabic walkthrough v2: the hand itself sits on each icon / on the page, with the tool's job above it.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const FAST = !!process.env.FAST; const V = __dirname, OUT = path.join(V, FAST ? 'fframes' : 'frames');
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT);
const b64 = (f) => fs.readFileSync(path.join(V, f)).toString('base64');
const ICON = 'data:image/png;base64,' + fs.readFileSync(path.join(V, '../../public-studio/icons/') + 'icon-512.png').toString('base64');
const MASK = 'data:image/png;base64,' + fs.readFileSync(path.join(V, '../../public-studio/icons/') + 'maskable-512.png').toString('base64');
// image, size, fingertip anchor (centroid of the fingertips)
const HANDS = [
  { src: 'hand1.png', w: 378, h: 230, tx: 374, ty: 56 },
  { src: 'hand2.png', w: 384, h: 231, tx: 380, ty: 78 },
  { src: 'hand3.png', w: 392, h: 230, tx: 386, ty: 105 },
  { src: 'hand4.png', w: 392, h: 237, tx: 386, ty: 105 },
  // the left hand, flipped from the user's icons: a thumb (Shift), a thumb and forefinger (Shift + Alt, and two fingers on the work)
  { src: 'hand-thumb.png', w: 310, h: 251, tx: 283, ty: 113, sc: 0.36 },
  { src: 'hand-span.png', w: 309, h: 361, tx: 172, ty: 19, t2x: 289, t2y: 212, sc: 0.36 },
  // the right hand's thumb and forefinger, as the user sent it: two fingers on the work
  { src: 'hand-span-r.png', w: 309, h: 361, tx: 137, ty: 19, t2x: 20, t2y: 212, sc: 0.36 },
].map((h) => ({ ...h, src: 'data:image/png;base64,' + b64(h.src) }));
const HW = 118; // on-screen width of a hand, CSS px

const CSS = `
@font-face { font-family: Plex; font-weight: 400; src: url(data:font/woff2;base64,${b64('ibm-plex-sans-arabic-arabic-400-normal.woff2')}) format('woff2'); }
@font-face { font-family: Plex; font-weight: 700; src: url(data:font/woff2;base64,${b64('ibm-plex-sans-arabic-arabic-700-normal.woff2')}) format('woff2'); }
/* larger icons for the lesson */
#install, #toast { display: none !important; }
/* the save menu above the work, so it is not taken for the picture */
#export { top: 74px !important; }
/* in the video only: what each kind of file is, small under its picture */
#export .ib { position: relative; overflow: visible; }
#export .ib::after { position: absolute; left: 50%; top: calc(100% - 2px); transform: translateX(-50%); white-space: nowrap; direction: ltr;
  font: 700 14px/1 Plex, sans-serif; color: #111; text-shadow: 0 0 2px #fff, 0 0 5px #fff, 0 0 10px #fff; pointer-events: none; }
#export .ib:has(img[src$="s-jpg.webp"])::after { content: 'JPG · PNG'; }
#export .ib:has(img[src$="s-psd.webp"])::after { content: 'PSD'; }
#export .ib:has(img[src$="s-pdf.webp"])::after { content: 'PDF'; }
#export .ib:has(img[src$="s-mp4.webp"])::after { content: 'MP4'; }
#export .ib:has(img[src$="s-save.webp"])::after { content: 'حفظ'; direction: rtl; font-size: 16px; }
#export .ib:has(img[src$="s-share.webp"])::after { content: 'مشاركة'; direction: rtl; font-size: 16px; }
#vo { position: fixed; inset: 0; z-index: 99999; pointer-events: none; direction: rtl; font-family: Plex, sans-serif; color: #fff; }
#vo * { box-sizing: border-box; }
#vo-card { position: absolute; inset: 0; opacity: 0; }
.vo-hand { position: absolute; height: auto; filter: drop-shadow(0 10px 14px rgba(0,0,0,.35)); }
#vo-lab { position: absolute; white-space: nowrap; color: #111; font-weight: 700; font-size: 33px; line-height: 1.1; padding: 2px 4px; direction: rtl; text-align: center; text-shadow: 0 0 2px #fff, 0 0 5px #fff, 0 0 10px #fff, 0 0 16px rgba(255,255,255,.95); }
#vo-ring { position: absolute; border-radius: 50%; border: 3px solid #f2c14e; box-shadow: 0 0 0 4px rgba(242,193,78,.25), 0 0 24px rgba(242,193,78,.6); opacity: 0; }
.vocard { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;
  background: radial-gradient(120% 80% at 50% 38%, #2b2b31 0%, #151518 55%, #0c0c0e 100%); }
.vocard h1 { margin: 0; font-size: 46px; font-weight: 700; }
.vocard h2 { margin: 0; font-size: 28px; font-weight: 700; line-height: 1.4; }
.vocard p { margin: 6px 0 0; font-size: 16px; color: #bfc0c6; line-height: 1.6; }
.gold { color: #e9c46a; }
.bar { direction: ltr; display: flex; align-items: center; gap: 8px; width: 300px; height: 44px; padding: 0 14px; border-radius: 22px;
  background: #2c2c31; box-shadow: inset 0 1px 0 rgba(255,255,255,.07), 0 8px 20px rgba(0,0,0,.4); font: 500 15px/1 system-ui, sans-serif; color: #e8e8ec; }
.sheet { position: absolute; left: 10px; right: 10px; bottom: 10px; border-radius: 26px; background: #f6f6f8; color: #1b1b1f; padding: 22px 22px 18px; box-shadow: 0 -10px 40px rgba(0,0,0,.35); }
.sheet .row { display: flex; align-items: center; gap: 14px; }
.sheet .row img { width: 58px; height: 58px; border-radius: 16px; }
.sheet .q { font-size: 20px; font-weight: 700; }
.sheet .btns { display: flex; justify-content: flex-start; gap: 10px; margin-top: 22px; }
.sheet .b { padding: 10px 22px; border-radius: 22px; font-size: 16px; font-weight: 700; }
.sheet .ok { background: #1f5fd6; color: #fff; } .sheet .no { color: #1f5fd6; }
.home { position: absolute; inset: 0; background: linear-gradient(160deg, #1d3b4a 0%, #142534 45%, #0d1420 100%); }
.home .g { position: absolute; width: 56px; height: 56px; border-radius: 17px; background: rgba(255,255,255,.10); box-shadow: inset 0 1px 0 rgba(255,255,255,.08); }
.home .me { position: absolute; overflow: hidden; box-shadow: 0 8px 18px rgba(0,0,0,.45); }
.home .me img { width: 100%; height: 100%; display: block; }
#vo-tags { position: absolute; inset: 0; }
.vo-tag { position: absolute; white-space: nowrap; color: #111; font-weight: 700; font-size: 33px; line-height: 1.1; padding: 2px 4px; text-align: center; text-shadow: 0 0 2px #fff, 0 0 5px #fff, 0 0 10px #fff, 0 0 16px rgba(255,255,255,.95); }
.vo-tag small { display: block; font-size: 18px; font-weight: 700; line-height: 1.3; margin-top: 2px; direction: rtl; }
#vo-lab small { display: block; font-size: 18px; font-weight: 700; line-height: 1.3; margin-top: 2px; }
`;

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: FAST ? 1 : 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.addInitScript(() => { let sd = 20261218; Math.random = () => { sd |= 0; sd = (sd + 0x6d2b79f5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; });
  await page.addInitScript(() => { Element.prototype.requestFullscreen = function () { return Promise.resolve(); }; try { screen.orientation.lock = () => Promise.resolve(); } catch {} });
  await page.goto('http://localhost:4180/');
  await page.waitForFunction(() => window.__app);
  await page.addStyleTag({ content: CSS });
  await page.evaluate(({ HANDS, HW }) => {
    const vo = document.createElement('div'); vo.id = 'vo';
    vo.innerHTML = '<div id="vo-card"></div><div id="vo-ring"></div><div id="vo-hands"></div><div id="vo-lab"></div><div id="vo-tags"></div>';
    document.body.append(vo);
    let cardKey = '', labKey = '';
    window.__vo = (s) => {
      const card = document.getElementById('vo-card');
      if (s.card !== cardKey) { cardKey = s.card; card.innerHTML = s.card || ''; }
      card.style.opacity = s.cardOp ?? 0;
      // hands: fingertip anchored at (x, y); flipped hands point left
      const box = { l: 1e9, t: 1e9, r: -1e9, b: -1e9 };
      const hh = document.getElementById('vo-hands');
      hh.innerHTML = '';
      for (const h of s.hands) {
        if (h.k >= 5) {
          // the left hand: its fingertip on (x, y); with q, the thumb's tip on q (the hand turns and grows to reach it)
          const H = HANDS[h.k - 1];
          let sc = H.sc, rot = 0;
          if (h.q) { const d = Math.hypot(h.q[0] - h.x, h.q[1] - h.y), d0 = Math.hypot(H.t2x - H.tx, H.t2y - H.ty); sc = d / d0; rot = Math.atan2(h.q[1] - h.y, h.q[0] - h.x) - Math.atan2(H.t2y - H.ty, H.t2x - H.tx); }
          const lift = (1 - (h.op ?? 1)) * 46, k = sc * (h.press ? 0.96 : 1), c = Math.cos(rot) * k, sn = Math.sin(rot) * k;
          const tx = h.x - lift - (c * H.tx - sn * H.ty), ty = h.y - (sn * H.tx + c * H.ty);
          const img = document.createElement('img'); img.className = 'vo-hand'; img.src = H.src;
          Object.assign(img.style, { left: '0px', top: '0px', width: H.w + 'px', opacity: h.op ?? 1, transformOrigin: '0 0', transform: `matrix(${c},${sn},${-sn},${c},${tx},${ty})` });
          hh.append(img);
          box.l = Math.min(box.l, tx); box.t = Math.min(box.t, ty); box.r = Math.max(box.r, tx + H.w * sc); box.b = Math.max(box.b, ty + H.h * sc);
          continue;
        }
        const H = HANDS[h.k - 1], sc = HW / H.w, w = H.w * sc, ht = H.h * sc;
        const flip = h.flip ?? (!h.up && h.x < 150);
        const tipX = (flip ? H.w - H.tx : H.tx) * sc, tipY = H.ty * sc;
        const lift = (1 - (h.op ?? 1)) * 46, dx = h.up ? 0 : flip ? lift : -lift;
        const left = h.x - tipX + dx, top = h.y - tipY + (h.up ? lift : lift * 0.4);
        const img = document.createElement('img'); img.className = 'vo-hand'; img.src = H.src;
        Object.assign(img.style, { left: left + 'px', top: top + 'px', width: w + 'px', opacity: h.op ?? 1,
          transformOrigin: `${tipX}px ${tipY}px`, transform: `${h.up ? 'rotate(-90deg) ' : ''}${flip ? 'scaleX(-1) ' : ''}scale(${h.press ? 0.93 : 1})` });
        if (flip) img.style.transformOrigin = `${w / 2}px ${tipY}px`;
        hh.append(img);
        if (h.up) { box.l = Math.min(box.l, h.x - ht / 2); box.r = Math.max(box.r, h.x + ht / 2); box.t = Math.min(box.t, h.y - 26); box.b = Math.max(box.b, h.y + w); continue; }
        box.l = Math.min(box.l, left); box.t = Math.min(box.t, top); box.r = Math.max(box.r, left + w); box.b = Math.max(box.b, top + ht);
      }
      const lab = document.getElementById('vo-lab');
      const k = s.lab ? s.lab.t + '|' + (s.lab.s || '') : '';
      if (k !== labKey) { labKey = k; lab.innerHTML = ''; if (s.lab) { const b = document.createElement('div'); b.textContent = s.lab.t; b.style.direction = /[A-Za-z]/.test(s.lab.t) ? 'ltr' : 'rtl'; lab.append(b); if (s.lab.s) { const m = document.createElement('small'); m.textContent = '(' + s.lab.s + ')'; lab.append(m); } } }
      if (s.lab && (s.hands.length || s.lab.y != null)) {
        const lw = lab.offsetWidth, lh = lab.offsetHeight;
        const tip = s.hands[s.lab.h ?? 0] || s.hands[0] || { x: 180, y: 320 };
        // the word always right over its hand(s): over the finger, or between two hands
        const hs = s.hands.filter((h) => h.k < 5);
        let cx = hs.length > 1 ? hs.reduce((t, h) => t + h.x, 0) / hs.length : tip.x;
        cx = Math.max(10 + lw / 2, Math.min(350 - lw / 2, cx));
        const ty = hs.length ? Math.min(...hs.map((h) => h.y)) : tip.y;
        let top = ty - (s.lab.gap ?? 44) - lh;
        if (top < 8) top = 8;
        lab.style.left = cx - lw / 2 + 'px'; lab.style.top = top + 'px';
        lab.style.opacity = s.labOp ?? 1;
      } else lab.style.opacity = 0;
      // extra captions pinned to a place: a word with its small line under it, centred on x, its top at y
      const tg = document.getElementById('vo-tags'), tk = JSON.stringify(s.tags || []);
      if (tg.dataset.k !== tk) {
        tg.dataset.k = tk; tg.innerHTML = '';
        for (const t of s.tags || []) {
          const d = document.createElement('div'); d.className = 'vo-tag';
          const b = document.createElement('div'); b.textContent = t.t; b.style.direction = /[A-Za-z]/.test(t.t) ? 'ltr' : 'rtl'; d.append(b);
          if (t.s) { const m = document.createElement('small'); m.textContent = '(' + t.s + ')'; d.append(m); }
          tg.append(d);
          const w = d.offsetWidth; d.style.left = Math.max(8, Math.min(352 - w, t.x - w / 2)) + 'px'; d.style.top = t.y + 'px';
        }
      }
      tg.style.opacity = s.labOp ?? 1;
      r0();
      function r0() {
      const r = document.getElementById('vo-ring');
      if (s.ring) Object.assign(r.style, { left: s.ring.x - s.ring.r + 'px', top: s.ring.y - s.ring.r + 'px', width: 2 * s.ring.r + 'px', height: 2 * s.ring.r + 'px', opacity: s.ring.op ?? 1 });
      else r.style.opacity = 0;
      }
    };
  }, { HANDS, HW });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => { window.__app.resize?.(); window.__app.ui.refreshPads(); window.__app.requestRender(); });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Animation.enable'); await cdp.send('Animation.setPlaybackRate', { playbackRate: +(process.env.RATE || 0.3) });

  // ---------------------------------------------------------------- frame machinery
  let n = 0;
  const st = { card: '', cardOp: 0, hands: [], lab: null, labOp: 1, ring: null, tags: [] };
  const nextFile = () => path.join(OUT, String(n++).padStart(5, '0') + '.jpg');
  let last = null;
  const MS = +(process.env.MS || 0.5), HS = +(process.env.HS || 0.3);
  let accM = 0, accH = 0, tCap = 0, nCap = 0;
  async function render() {
    await page.evaluate((s) => window.__vo(s), st);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  }
  async function capture() {
    if (FAST && n % 10) { n++; return; }
    const t0 = Date.now();
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, clip: { x: 0, y: 0, width: 360, height: 640, scale: FAST ? 1 : 2 } });
    last = nextFile(); fs.writeFileSync(last, Buffer.from(data, 'base64')); tCap += Date.now() - t0; nCap++;
  }
  const link = (k) => { for (let i = 0; i < k; i++) { if (FAST && n % 10) { n++; continue; } if (last) fs.linkSync(last, nextFile()); else n++; } };
  async function snap() { await render(); accM += MS; if (accM >= 1) { accM -= 1; await capture(); } }
  const hold = (k) => { accH += k * hsCur; const c = Math.floor(accH); accH -= c; link(c); };
  let hsCur = HS; const HT = +(process.env.HT || 0.6); const choosing = async (fn) => { const o = hsCur; hsCur = HT; try { return await fn(); } finally { hsCur = o; } };
  const F = async (k = 1) => { accH += k * hsCur; const c = Math.floor(accH); accH -= c; if (c === 0) { await render(); return; } for (let i = 0; i < c; i++) { await render(); await capture(); } };
  const settle = async () => { for (let i = 0; i < 24; i++) { const busy = await page.evaluate(() => document.getAnimations().some((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().endTime !== Infinity)); if (!busy) return; await render(); await capture(); } };
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  async function tween(frames, fn) { for (let i = 1; i <= frames; i++) { fn(ease(i / frames)); await snap(); } }
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q, i) => ({ x: q[0], y: q[1], id: i, force: 0.6, radiusX: 4, radiusY: 4 })) });
  const rect = async (sel, i = 0) => { await settle(); return rect0(sel, i); };
  const rect0 = (sel, i = 0) => page.evaluate(([s, i]) => { const r = document.querySelectorAll(s)[i].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; }, [sel, i]);
  const app = (fn, arg) => page.evaluate(fn, arg);
  const path_ = (f, N) => Array.from({ length: N + 1 }, (_, i) => f(i / N));

  // hand in, with its label
  async function handIn(hands, lab, tags = []) {
    st.hands = hands.map((h) => ({ up: true, ...h, op: 0 })); st.lab = lab; st.labOp = 0; st.tags = tags;
    await tween(+(process.env.TIN || 9), (e) => { st.hands.forEach((h) => (h.op = e)); st.labOp = e; });
  }
  async function handOut() {
    if (!st.hands.length) { st.tags = []; return; }
    await tween(+(process.env.TOUT || 6), (e) => { st.hands.forEach((h) => (h.op = 1 - e)); st.labOp = 1 - e; });
    st.hands = []; st.lab = null; st.tags = [];
  }
  const setHand = (x, y) => { st.hands[0].x = x; st.hands[0].y = y; };
  // fingertip where the hand rests on an icon: on its near edge so the icon stays visible
  const onIcon = (r, side = r.x > 180 ? 'r' : 'l') => side === 'r' ? [r.x - r.w * 0.22, r.y + r.h * 0.12] : [r.x + r.w * 0.22, r.y + r.h * 0.12];
  async function tapIcon(r, lab, k = 1, holdBefore = 14, holdAfter = 16, tx = r.x, ty = r.y) {
    const x = tx, y = ty + Math.min(r.h, 60) * 0.1;
    if (!lab.at && r.x > 290) lab = { ...lab, at: 'left' };
    await handIn([{ k, x, y }], lab);
    await F(holdBefore);
    st.hands[0].press = true; await F(3);
    await touch('touchStart', [[tx, ty]]); await touch('touchEnd', []);
    st.hands[0].press = false; await F(holdAfter);
  }
  async function stroke(pts, every = 2) {
    await touch('touchStart', [pts[0]]);
    for (let i = 1; i < pts.length; i++) {
      await touch('touchMove', [pts[i]]);
      if (i % every === 0) { setHand(...pts[i]); await snap(); }
    }
    await touch('touchEnd', []);
    await page.waitForTimeout(60); setHand(...pts[pts.length - 1]); await F(2);
  }
  async function glide(to, frames = 8) {
    const h = st.hands[0], fx = h.x, fy = h.y;
    await tween(frames, (e) => setHand(fx + (to[0] - fx) * e, fy + (to[1] - fy) * e));
  }
  async function multiTap(k, c, lab) { return choosing(() => multiTap0(k, c, lab)); }
  async function multiTap0(k, c, lab) {
    const spread = [[-11, 11], [-20, 0, 20], [-30, -10, 10, 30]][k - 2];
    const pts = spread.map((d) => [c[0] + d, c[1]]);
    await handIn([{ k, x: c[0], y: c[1] }], lab);
    await F(16);
    st.hands[0].press = true; await F(3);
    await touch('touchStart', pts); await touch('touchEnd', []);
    // the app knows a tap of several fingers a moment after they lift: the change is filmed while the hand is still there
    await page.waitForTimeout(450);
    st.hands[0].press = false; await F(26);
  }


