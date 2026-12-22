  // ================================================================ Studio walkthrough, v2: one word over the hand
  const T0 = Date.now();
  const MEDIA = path.join(V, 'media');
  const TI = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q) => ({ x: q[0], y: q[1], id: q[2] ?? 0, force: 0.6, radiusX: 4, radiusY: 4 })) });
  const wait = (ms) => page.waitForTimeout(ms);
  const seen = new Set();
  const W = (t) => (t ? (typeof t === 'string' ? { t } : t) : null);
  const cp = (k) => { if (process.env.STOP === String(k)) { console.log('frames', n); process.exit(0); } };
  const R = async (sel, i = 0) => { await settle(); return R0(sel, i); };
  const R0 = (sel, i = 0) => page.evaluate(([s, i]) => { const e = document.querySelectorAll(s)[i]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; }, [sel, i]);
  const RS = async (sel) => { await settle(); return RS0(sel); };
  const RS0 = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, left: r.x }; }), sel);
  const tapAt = async (x, y) => { await TI('touchStart', [[x, y, 9]]); await TI('touchEnd', []); };
  const dbg = (m) => app((m) => { const a = window.__app; return m + ' idle=' + a.idle + ' tool=' + a.tool + ' shape=' + a.shape + ' layers=' + a.doc.layers.length + ' float=' + (a.float?.layers.length ?? 0) + ' active=' + a.doc.active + ' resize=' + a.resizeMode; }, m).then(console.log);
  const quiet = () => app(() => window.__app.ui.closePanels());
  const CUP = await rect('#cup'), PAL = await rect('#drop'), EASEL = await rect('#dock button', 2);
  const corners = () => app(() => { const a = window.__app; if (!a.float) return null; return a.xformHandles().corners.map((p) => [p.x, p.y]); });
  // a tap with the hand: in, press, out
  async function tap(r, word, k = 1, before = 12, after = 12, at) { return choosing(() => tap0(r, word, k, before, after, at)); }
  async function tap0(r, word, k = 1, before = 12, after = 12, at) {
    const x = at ? at[0] : r.x, y = at ? at[1] : r.y;
    await handIn([{ k, x, y: y + 2, up: true }], W(word));
    await F(before); st.hands[0].press = true; await F(2);
    await tapAt(x, y); st.hands[0].press = false; await F(after);
    await handOut();
  }
  // a press held a little: a dab of a stamp, or a hold
  async function press(x, y, ms) { await TI('touchStart', [[x, y, 9]]); await F(2); await wait(ms); await TI('touchEnd', []); }
  // drag with the hand, the finger moving at once so it is never taken for a long press
  async function drag(from, to, frames = 22, word, opts = {}) {
    const rs = opts.rest ?? [];
    if (word !== undefined) await handIn([{ k: 1, x: from[0], y: from[1], up: opts.up ?? true }, ...(rs.length ? [{ k: 1, x: rs[0][0], y: rs[0][1], up: false, flip: true }] : [])], word ? W(word) : null);
    else await glide(from, 6);
    await F(opts.wait ?? 8);
    st.hands[0].press = true;
    const rest = opts.rest ?? [];
    if (rest.length) { if (st.hands[1]) st.hands[1].press = true; await TI('touchStart', rest); await wait(300); }
    await TI('touchStart', [...rest, [from[0], from[1], 9]]);
    const path = opts.path ?? ((e) => [from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e]);
    for (let i = 1; i <= frames; i++) {
      const e = 1 - Math.pow(1 - i / frames, 2), p = path(e);
      await TI('touchMove', [...rest, [p[0], p[1], 9]]); st.hands[0].x = p[0]; st.hands[0].y = p[1]; await snap();
    }
    await F(4); await TI('touchEnd', rest); st.hands[0].press = false; await F(6);
    if (rest.length) { await TI('touchEnd', []); if (st.hands[1]) st.hands[1].press = false; await F(4); }
  }
  async function knob(sel, dx, dy, word) {
    const r = await R(sel);
    await handIn([{ k: 1, x: r.x, y: r.y + 2, up: true }], W(word));
    await F(10); st.hands[0].press = true;
    await TI('touchStart', [[r.x, r.y, 9]]);
    for (let i = 1; i <= 20; i++) { const e = ease(i / 20); await TI('touchMove', [[r.x + dx * e, r.y + dy * e, 9]]); const k = await R(sel); st.hands[0].x = k.x; st.hands[0].y = k.y + 2; await snap(); }
    await F(8); await TI('touchEnd', []); st.hands[0].press = false; await F(8); await handOut();
  }
  async function line(pts, word) {
    await handIn([{ k: 1, x: pts[0][0], y: pts[0][1], up: true }], W(word));
    await F(6); st.hands[0].press = true;
    await TI('touchStart', [[pts[0][0], pts[0][1], 9]]);
    for (let i = 1; i < pts.length; i++) { await TI('touchMove', [[pts[i][0], pts[i][1], 9]]); if (i % 2 === 0) { setHand(...pts[i]); await snap(); } }
    await TI('touchEnd', []); st.hands[0].press = false; setHand(...pts[pts.length - 1]); await F(8); await handOut();
  }
  const openTools = () => tap(CUP, null);
  // the tools by name (the column also holds the long sponge and eraser shown only on a screen on its side): the visible one
  const TOOLS9 = ['pen', 'brush', 'marker', 'pastel', 'paint', 'knife', 'airbrush', 'charcoal', 'smudge', 'cutter', 'ruler', 'sponge', 'eraser'];
  const pickTool = async (i, word) => { await settle(); const rs = (await RS0('#toolgrid .t-' + TOOLS9[i])).filter((r) => r.w > 0); await tap(rs[0], word, 1, 10, 14); };
  const layersHead = () => RS('#layers .head button');
  const openLayers = () => tap(EASEL, null);
  // a colour from the wheel: hue at an angle, then light/dark from the square
  async function colour(deg, sx, sy, word = 'الألوان', setTo = null) { return choosing(() => colour0(deg, sx, sy, word, setTo)); }
  async function colour0(deg, sx, sy, word = 'الألوان', setTo = null) {
    await tap(PAL, null);
    const wh = await R('#colors canvas.wheel');
    const Rw = wh.w / 2, a = (deg * Math.PI) / 180, hx = wh.x + Math.sin(a) * Rw * 0.9, hy = wh.y - Math.cos(a) * Rw * 0.9;
    await handIn([{ k: 1, x: hx, y: hy, up: true }], null);
    await F(8); st.hands[0].press = true; await F(2); await tapAt(hx, hy); st.hands[0].press = false; await F(8);
    const half = Rw * 0.8 * Math.SQRT1_2 * 0.96, qx = wh.x - half + sx * 2 * half, qy = wh.y - half + sy * 2 * half;
    await glide([qx, qy], 8); st.hands[0].press = true; await F(2); await tapAt(qx, qy); st.hands[0].press = false; await F(12);
    await handOut(); await quiet(); await F(4);
    if (setTo) await app((c) => window.__app.useColor(c, true), setTo);
  }

  const N = null;
  async function shape(from, to, rest, word, restK = 1) {
    const hs = [{ k: 1, x: from[0], y: from[1], up: true }];
    if (rest.length) hs.push({ k: restK, x: rest.reduce((s, r) => s + r[0], 0) / rest.length, y: rest[0][1], up: false, flip: true });
    await handIn(hs, W(word)); await F(10);
    if (rest.length) { st.hands[1].press = true; await TI('touchStart', rest); await wait(300); }
    const H = st.hands[0]; H.press = true;
    await TI('touchStart', [...rest, [from[0], from[1], 9]]);
    for (let i = 1; i <= 30; i++) { const e = 1 - Math.pow(1 - i / 30, 2.2), x = from[0] + (to[0] - from[0]) * e, y = from[1] + (to[1] - from[1]) * e; await TI('touchMove', [...rest, [x, y, 9]]); H.x = x; H.y = y; await snap(); }
    await F(10); await TI('touchEnd', rest); H.press = false; await F(4);
    if (rest.length) { await TI('touchEnd', []); st.hands[1].press = false; }
    await F(14); await handOut();
    await app(() => window.__app.commitFloat());
  }
  // a new layer, named by its three dots
  async function newLayer(name) {
    await openLayers();
    const hd = await layersHead();
    await tap(hd[3], N, 1, 12, 14);
    const ar = await app(() => { const a = window.__app; return a.doc.layers.length - 1 - a.doc.active; });
    const dots = await RS('#layers .lrow:not(.bg) .ldots');
    await tap(dots[ar], N, 1, 12, 10);
    await wait(300);
    const inp = await R('#layers .lrename input');
    if (inp) { st.hands = []; for (const ch of name) { await page.keyboard.type(ch); await F(4); } await F(10); }
    const okb = await R('#layers .lrename button');
    if (okb) await tap(okb, N, 1, 8, 16);
    await quiet(); await F(6);
  }
  const fern = (pts) => line(pts, N);
  // ================================================================ v5: the user's own storyboard, scene by scene
  const openLayers2 = async () => { if (!(await app(() => window.__app.ui.layersOpen()))) await tap(EASEL, null); };
  const rowsTop = () => RS('#layers .lrow:not(.bg)');
  const rowOf = async (l) => { const rs = await rowsTop(); const n = await app(() => window.__app.doc.layers.length); return rs[n - 1 - l]; };
  const idx = (name) => app((nm) => window.__app.doc.layers.findIndex((l) => l.__tag === nm), name);
  const tagActive = (name) => app((nm) => { const a = window.__app; a.doc.layers[a.doc.active].__tag = nm; }, name);
  const addLayer = async () => { await openLayers2(); const hd = await layersHead(); await tap(hd[3], N, 1, 12, 14); };
  const layerState = () => app(() => { const a = window.__app; return a.doc.layers.map((l, i) => (i === a.doc.active ? '*' : '') + (l.__tag || '?') + (l.visible ? '' : '(h)') + (l.text ? '[t]' : '') + (l.media ? '[m]' : '')).join(' | ') + ' shield=' + (a.shield ? a.shield.mode + ':' + (a.shield.layer.__tag || '?') : '-'); });
  const say = async (m) => console.log(m, '::', await layerState(), 'frames', n);
  // a still finger held while the other hand works: 👉 from the left, its word under it
  // the left hand's thumb (Shift), or its thumb and forefinger (Shift + Alt), resting high on the screen
  // a still finger (Shift) or two (Shift + Alt) 👉 from the left, high on the screen, the word under it
  const REST1 = [[64, 196, 5]], REST2 = [[64, 186, 5], [64, 208, 6]];
  const TAG1 = { t: 'Shift', s: 'نقر مطوّل على الشاشة', x: 92, y: 226 }, TAG2 = { t: 'Shift + Alt', s: 'نقر مطوّل بإصبعين', x: 98, y: 230 };
  const restHand = (rest, k = rest.length) => ({ k, x: rest[0][0], y: rest.reduce((s, r) => s + r[1], 0) / rest.length, up: false, flip: false });
  async function shape2(from, to, rest, tag, restK = 1) {
    const hs = [{ k: 1, x: from[0], y: from[1], up: true }];
    if (rest.length) hs.push(restHand(rest, restK));
    await handIn(hs, null, tag ? [tag] : []); await F(14);
    if (rest.length) { st.hands[1].press = true; await TI('touchStart', rest); await wait(300); }
    const H = st.hands[0]; H.press = true;
    await TI('touchStart', [...rest, [from[0], from[1], 9]]);
    for (let i = 1; i <= 30; i++) { const e = 1 - Math.pow(1 - i / 30, 2.2), x = from[0] + (to[0] - from[0]) * e, y = from[1] + (to[1] - from[1]) * e; await TI('touchMove', [...rest, [x, y, 9]]); H.x = x; H.y = y; await snap(); }
    await F(10); await TI('touchEnd', rest); H.press = false; await F(4);
    if (rest.length) { await TI('touchEnd', []); st.hands[1].press = false; }
    await F(16); await handOut();
    await app(() => window.__app.commitFloat());
  }
  // several quick taps on one spot: the hand presses each time, the real taps land together at the end
  async function taps(at, k, word) {
    await handIn([{ k: 1, x: at[0], y: at[1] + 2, up: true }], W({ cx: 90, ...word }));
    await F(14);
    for (let i = 0; i < k; i++) { st.hands[0].press = true; await F(2); st.hands[0].press = false; await F(2); }
    for (let i = 0; i < k; i++) { await tapAt(at[0], at[1]); if (i < k - 1) await wait(70); }
    await wait(380); await F(20); await handOut();
  }
  const curvePts = (pts, N = 40) => {
    // Catmull-Rom through the points
    const out = [];
    for (let s = 0; s < pts.length - 1; s++) {
      const p0 = pts[Math.max(0, s - 1)], p1 = pts[s], p2 = pts[s + 1], p3 = pts[Math.min(pts.length - 1, s + 2)];
      const m = Math.max(2, Math.round(N / (pts.length - 1)));
      for (let i = 0; i < m; i++) {
        const t = i / m, t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  };
  async function sprayC(pts, every = 3, dwell = 0) {
    // with a dwell, steps of about 8 px: a slower finger that moves too little is read as a long press (the colour picker)
    const P = curvePts(pts, dwell ? 18 : 36);
    await handIn([{ k: 1, x: P[0][0], y: P[0][1], up: true }], null); await F(3); st.hands[0].press = true;
    await TI('touchStart', [[P[0][0], P[0][1], 9]]);
    for (let i = 1; i < P.length; i++) { await TI('touchMove', [[P[i][0], P[i][1], 9]]); if (dwell) await wait(dwell); if (i % every === 0) { setHand(...P[i]); await snap(); } }
    await TI('touchEnd', []); st.hands[0].press = false; setHand(...P[P.length - 1]); await F(3);
  }
  // a row held a moment, lifted, and carried down to another place in the list
  async function rowDrag(r, toY, word) {
    const x = r.x + 10;
    await handIn([{ k: 1, x, y: r.y + 2, up: true }], W(word));
    await F(14); st.hands[0].press = true;
    await TI('touchStart', [[x, r.y, 9]]); await F(6); await wait(450); await F(6);
    for (let i = 1; i <= 16; i++) { const e = ease(i / 16), y = r.y + (toY - r.y) * e; await TI('touchMove', [[x, y, 9]]); st.hands[0].y = y + 2; await snap(); }
    await F(6); await TI('touchEnd', []); st.hands[0].press = false; await F(14); await handOut();
  }

  // ---------------------------------------------------------------- intro
  st.card = `<div class="vocard"><img src="${ICON}" style="width:180px;height:auto;border-radius:40px;filter:drop-shadow(0 18px 30px rgba(0,0,0,.55))"><h1 style="margin-top:22px">ستوديو</h1></div>`;
  st.cardOp = 1; await F(55); await tween(12, (e) => { st.cardOp = 1 - e; }); st.card = ''; await F(10);
  await app(() => { window.__app.doc.layers[0].__tag = 'base'; });

  // ---------------------------------------------------------------- 1 · the layers; the work area is set from the background
  await openLayers2();
  { const bg = await R('#layers .lrow.bg'); await tap(bg, W({ t: 'المساحة', s: 'النقر على الخلفية', cx: 92 }), 1, 14, 16); }
  // the buttons under the background, seen without a word: the grid, its middle lines, then its squares
  await wait(450); await F(6);
  { const gb = await RS('#layers .lmenu button'); console.log('bg buttons', gb.length);
    if (gb.length >= 3) { await tap(gb[2], N, 1, 10, 16); const g2 = await RS('#layers .lmenu button'); await tap(g2[2], N, 1, 8, 20); } }
  {
    // the top edge down and the bottom edge up: a square work area
    let h = await app(() => window.__app.resizeHandles().handles);
    console.log('resize handles', JSON.stringify(h));
    await drag([h.n.x, h.n.y + 6], [h.n.x, 140], 22, null, { wait: 10 }); await F(8);
    h = await app(() => window.__app.resizeHandles().handles);
    await dbg('before s ' + JSON.stringify(h.s) + ' at ' + (await app(() => { const e = document.elementFromPoint(170, 620); return e.tagName + '.' + e.className; })));
    const sx = h.s.x - 14;
    await app(() => { document.querySelector('#dock').style.pointerEvents = 'none'; });
    await drag([h.s.x - 16, h.s.y - 10], [h.s.x - 16, 140 + (h.e.x - h.w.x)], 26, undefined, { wait: 6 }); await F(10); await handOut();
    await app(() => { document.querySelector('#dock').style.pointerEvents = ''; });
    await app(() => window.__app.endResize()); await quiet(); await F(6);
    const rr = await app(() => { const a = window.__app; return { d: [a.doc.w, a.doc.h], r: a.resizeHandles().rect }; });
    console.log('doc', JSON.stringify(rr));
    // two fingers of the other hand: the work area smaller, then to its place
    const c0 = [(rr.r[0].x + rr.r[2].x) / 2, (rr.r[0].y + rr.r[2].y) / 2], S0 = rr.r[1].x - rr.r[0].x;
    const c1 = [180, 304], k = 340 / S0, L = Math.hypot(117, 193), u = [-117 / L, 193 / L], d0 = 92;
    const at = (e) => { const d = d0 * (1 + (k - 1) * e - 0.32 * Math.sin(Math.PI * e)), m = [c0[0] + (c1[0] - c0[0]) * e, c0[1] + (c1[1] - c0[1]) * e];
      return [[m[0] - u[0] * d / 2, m[1] - u[1] * d / 2, 0], [m[0] + u[0] * d / 2, m[1] + u[1] * d / 2, 1]]; };
    let p = at(0);
    await handIn([{ k: 7, x: p[0][0], y: p[0][1], q: [p[1][0], p[1][1]] }], W({ t: 'تحجيم', s: 'بإصبعين' }));
    await F(10); st.hands[0].press = true;
    await TI('touchStart', p);
    for (let i = 1; i <= 40; i++) { p = at(ease(i / 40)); await TI('touchMove', p); Object.assign(st.hands[0], { x: p[0][0], y: p[0][1], q: [p[1][0], p[1][1]] }); await snap(); }
    await F(6); await TI('touchEnd', []); st.hands[0].press = false; await F(14); await handOut();
    console.log('view after pinch', JSON.stringify(await app(() => window.__app.resizeHandles().rect)));
  }
  cp(1);
  // the grid's third tap: none again (the buttons show under the background once more)
  await openLayers2();
  { const bg = await R('#layers .lrow.bg'); await tap(bg, N, 1, 10, 10); await wait(450); await F(4);
    const gb = await RS('#layers .lmenu button'); if (gb.length >= 3) await tap(gb[2], N, 1, 8, 14); }
  await app(() => { const a = window.__app; if (a.resizeMode) a.endResize(); });
  await quiet(); await F(6);
  // a new layer
  await addLayer();
  await tagActive('pencil'); await quiet(); await F(4);
  await say('pencil layer');

  // ---------------------------------------------------------------- 2 · the pencil, a brush, the colours; three lines
  await openTools();
  // every tool shown, top to bottom, the hand passing over each one (none taken): the artist's note for v10
  {
    const names = ['pen', 'brush', 'marker', 'pastel', 'paint', 'knife', 'airbrush', 'roller', 'charcoal', 'smudge', 'ruler', 'cutter', 'sponge', 'eraser'];
    const pts = [];
    for (const nm of names) { const r = (await RS0('#toolgrid .ib:not(.long).t-' + nm)).filter((q) => q.w > 0)[0]; if (r) pts.push([r.x + r.w * 0.18, r.y]); }
    console.log('tools shown', pts.length);
    await handIn([{ k: 1, x: pts[0][0], y: pts[0][1] + 2, up: true }], null); await F(6);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      for (let f = 1; f <= 4; f++) { const e = ease(f / 4); setHand(a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e + 2); await snap(); }
      await F(2);
    }
    await F(6); await handOut();
  }
  await pickTool(1, N);
  { const bl = await RS('#brushes .bbody .blist > *'); console.log('pencil brushes', bl.length); await tap(bl[Math.min(4, bl.length - 1)], N, 1, 12, 12); }
  await quiet(); await F(4);
  await colour(220, 0.7, 0.35, N, { r: 52, g: 78, b: 140 });
  await line(curvePts([[40, 190], [130, 165], [230, 215], [320, 180]], 40), N);
  await knob('.knob2.ball', 0, +(process.env.PS || -18), N);
  console.log('pencil', JSON.stringify(await app(() => { const a = window.__app; return [a.set.size, a.set.opacity]; })));
  await line(curvePts([[40, 300], [130, 270], [230, 325], [320, 290]], 40), N);
  await knob('.knob2.cube', -46, 0, N);
  await app(() => { const a = window.__app; a.set.opacity = 0.5; a.ui.refreshPads(); });
  console.log('pencil2', JSON.stringify(await app(() => { const a = window.__app; return [a.set.size, a.set.opacity]; })));
  await line(curvePts([[40, 410], [130, 380], [230, 435], [320, 400]], 40), N);
  await F(10);
  cp(2);

  // ---------------------------------------------------------------- 3 · the layer away: its menu, the bin
  await openLayers2();
  {
    let r = await rowOf(await idx('pencil'));
    await tap(r, N, 1, 10, 6); await wait(400); await F(4);
    r = await rowOf(await idx('pencil'));
    await tap(r, N, 1, 8, 6); await wait(450); await F(6);
    const mb = await RS('#layers .lmenu button');
    console.log('menu buttons', mb.length);
    if (mb.length) await tap(mb[mb.length - 1], N, 1, 12, 14);
  }
  await say('deleted');

  // ---------------------------------------------------------------- 4 · a new layer; the pen, its angle, breadth and smoothness; the letter ه
  await addLayer();
  await tagActive('heh'); await quiet(); await F(4);
  await openTools();
  await pickTool(0, N);
  {
    const d = await R('#brushes .penopts .dial'), k0 = await R('#brushes .penopts .dial .dk');
    if (d && k0) {
      const rr = Math.hypot(k0.x - d.x, k0.y - d.y), a0 = Math.atan2(k0.y - d.y, k0.x - d.x), a1 = (45 * Math.PI) / 180, a2 = (125 * Math.PI) / 180;
      const P = (a) => [d.x + Math.cos(a) * rr, d.y + Math.sin(a) * rr];
      await handIn([{ k: 1, x: k0.x, y: k0.y + 2, up: true }], null); await F(10); st.hands[0].press = true;
      await TI('touchStart', [[...P(a0), 9]]);
      for (let i = 1; i <= 26; i++) { const p = P(a0 + (a1 - a0) * ease(i / 26)); await TI('touchMove', [[...p, 9]]); st.hands[0].x = p[0]; st.hands[0].y = p[1] + 2; await snap(); }
      await F(10);
      for (let i = 1; i <= 26; i++) { const p = P(a1 + (a2 - a1) * ease(i / 26)); await TI('touchMove', [[...p, 9]]); st.hands[0].x = p[0]; st.hands[0].y = p[1] + 2; await snap(); }
      await F(6); await TI('touchEnd', []); st.hands[0].press = false; await F(8); await handOut();
    }
  }
  await knob('#brushes .track.tilt .knob', 34, 0, N);
  await knob('#brushes .track.tilt .knob', -34, 0, N);
  await quiet(); await F(4);
  console.log('pen', JSON.stringify(await app(() => { const a = window.__app; return [a.set.size, a.pen]; })));
  await knob('.knob2.ball', 0, -14, N);
  console.log('pen', JSON.stringify(await app(() => { const a = window.__app; return [a.set.size, a.pen]; })));
  // خط, the user's own letters, appearing behind the finger in the order a pen writes them
  {
    const KP = JSON.parse(fs.readFileSync(path.join(V, 'media2', 'khatt-path.json'), 'utf8'));
    const img = 'data:image/png;base64,' + b64('media2/khatt.png'), tmap = 'data:image/png;base64,' + b64('media2/khatt-t.png');
    const SW = 270, SC = SW / 742, CX = 180, CY = 300, ICX = 461, ICY = 252; // the word's ink spans x 90..832, y 40..465
    const toS = (p) => [CX + (p[0] - ICX) * SC, CY + (p[1] - ICY) * SC];
    await app(async ({ img, tmap, box }) => {
      const a = window.__app, L = a.doc.layers[a.doc.active];
      const ld = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = s; });
      const [I, T] = await Promise.all([ld(img), ld(tmap)]);
      const p0 = a.view.toDoc(box.x0, box.y0), p1 = a.view.toDoc(box.x1, box.y1);
      const x0 = Math.round(p0.x), y0 = Math.round(p0.y), w = Math.round(p1.x - p0.x), h = Math.round(p1.y - p0.y);
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      g.drawImage(I, 0, 0, w, h); const src = g.getImageData(0, 0, w, h);
      g.clearRect(0, 0, w, h); g.imageSmoothingEnabled = false; g.drawImage(T, 0, 0, w, h); const tm = g.getImageData(0, 0, w, h).data;
      const t = new Float32Array(w * h); for (let i = 0; i < w * h; i++) t[i] = (tm[i * 4] * 256 + tm[i * 4 + 1]) / 65000;
      window.__khatt = (T0) => {
        const out = new ImageData(w, h), d = out.data, s = src.data;
        for (let i = 0; i < w * h; i++) if (t[i] <= T0) { d[i * 4] = s[i * 4]; d[i * 4 + 1] = s[i * 4 + 1]; d[i * 4 + 2] = s[i * 4 + 2]; d[i * 4 + 3] = s[i * 4 + 3]; }
        L.ctx.putImageData(out, x0, y0); L.touch(); a.requestRender();
      };
    }, { img, tmap, box: { x0: CX - ICX * SC, y0: CY - ICY * SC, x1: CX + (958 - ICX) * SC, y1: CY + (508 - ICY) * SC } });
    const P = KP.pts, s0 = toS(P[0]);
    await handIn([{ k: 1, x: s0[0], y: s0[1], up: true }], null); await F(6); st.hands[0].press = true;
    const NF = 90;
    for (let i = 1; i <= NF; i++) {
      const T0 = i / NF; let j = 0; while (j < P.length - 1 && P[j + 1][2] <= T0) j++;
      const q = toS(P[j]); await app((v) => window.__khatt(v), T0); setHand(q[0], q[1]);
      const lift = j < P.length - 1 && P[j + 1][3] !== P[j][3];
      st.hands[0].press = !lift; await snap();
    }
    st.hands[0].press = false; await F(8); await handOut();
  }
  await F(14);
  cp(3);

  // ---------------------------------------------------------------- 5 · the layer hidden; the first layer chosen again
  await openLayers2();
  {
    let r = await rowOf(await idx('heh'));
    await tap(r, N, 1, 10, 6); await wait(400); await F(4);
    r = await rowOf(await idx('heh'));
    await tap(r, N, 1, 8, 6); await wait(450); await F(6);
    const mb = await RS('#layers .lmenu button');
    if (mb.length > 1) await tap(mb[1], N, 1, 12, 16);
    r = await rowOf(await idx('base'));
    await tap(r, N, 1, 10, 12);
  }
  await quiet(); await F(4);
  await say('heh hidden');

  // ---------------------------------------------------------------- 6 · the ruler, the square, a light colour; free, Shift, smooth, Shift + Alt
  await openTools();
  await pickTool(10, N);
  { const sq = await R('#brushes .shapegrid .stamp', 7); await tap(sq, N, 1, 10, 12); }
  await quiet(); await F(4);
  await colour(42, 0.06, 0.04, N, { r: 243, g: 233, b: 212 });
  await app(() => { const a = window.__app; a.tools.ruler.smooth = 0.3; a.armShape('square'); });
  await shape2([40, 206], [320, 380], [], null);
  await multiTap(2, [180, 330], W({ t: 'تراجع', s: 'النقر بإصبعين' })); await handOut();
  await app(() => window.__app.armShape('square'));
  await shape2([30, 154], [330, 454], REST1, TAG1, 1);
  await multiTap(2, [180, 330], W({ t: 'تراجع', s: 'النقر بإصبعين' })); await handOut();
  await openTools();
  await pickTool(10, N);
  await knob('#brushes .stab .knob', 70, 0, N);
  await quiet(); await F(4);
  await app(() => { const a = window.__app; a.tools.ruler.smooth = 0.92; a.armShape('square'); });
  await shape2([180, 304], [330, 454], REST2, TAG2, 2);
  await say('square');
  cp(4);

  // ---------------------------------------------------------------- 7 · a new layer; the sponge, a leaf, green, size and lightness
  await addLayer(); await tagActive('back'); await quiet(); await F(4);
  await openTools();
  await pickTool(11, N);
  { const s0 = await R('#brushes .stampgrid:not(.shapegrid) > *', 10); await tap(s0, N, 1, 12, 12); }
  await app(() => { const a = window.__app; a.tools.sponge.smooth = 1; });
  await quiet(); await F(4);
  await colour(125, 0.45, 0.08, N, { r: 146, g: 226, b: 150 });
  await knob('.knob2.ball', 0, -14, N);
  await app(() => { const a = window.__app; a.tools.sponge.size = 175 * a.dpr; a.tools.sponge.smooth = 1; a.ui.refreshPads(); });
  await knob('.knob2.cube', -40, 0, N);
  await app(() => { const a = window.__app; a.tools.sponge.opacity = 0.5; a.ui.refreshPads(); });
  cp(5);

  // ---------------------------------------------------------------- 8 · the shield outside the square; leaves only inside it
  await openLayers2();
  { const r = await rowOf(await idx('base')); await taps([r.x, r.y], 3, { t: 'درع', s: 'ثلاث نقرات' }); }
  { const r = await rowOf(await idx('back')); await tap(r, N, 1, 10, 12); }
  await quiet(); await F(10);
  await say('shield');
  await sprayC([[290, 300], [258, 226], [180, 196], [102, 226], [70, 304], [102, 382], [180, 412], [258, 382], [292, 306]], 3);
  await sprayC([[40, 300], [140, 284], [220, 322], [320, 298]], 3);
  await handOut(); await F(14);
  cp(6);

  // ---------------------------------------------------------------- 9 · a layer in front of the cup to come: big dark leaves; the shield lifted
  await addLayer(); await tagActive('front'); await quiet(); await F(4);
  await app(() => { const a = window.__app; a.tools.sponge.size = +(window.__FS || 185) * a.dpr; a.tools.sponge.opacity = 1; a.ui.refreshPads(); });
  await colour(128, 0.55, 0.4, N, { r: 96, g: 150, b: 88 });
  // the big dark leaves last: the two-finger undo below takes them away in plain sight, and three fingers bring them back
  await sprayC([[232, 452], [298, 446], [326, 398]]);
  await sprayC([[40, 326], [44, 396], [72, 442], [132, 452]]);
  await handOut(); await F(8);
  await openLayers2();
  { const b = await R('#layers .tapshield'); if (b) await tap(b, W({ t: 'إلغاء', s: 'النقر على الدرع', cx: 90 }), 1, 14, 18); }
  await quiet(); await F(6);
  // the hand taps high on the square, so the dark leaves it takes away and brings back are in plain sight below it
  await multiTap(2, [180, 186], W({ t: 'تراجع', s: 'النقر بإصبعين' })); await handOut();
  await multiTap(3, [180, 186], W({ t: 'تقدّم', s: 'النقر بثلاثة أصابع' })); await handOut();
  await say('front');
  // the roller: one ornament band along the foot of the square, bending with the line (the artist's note for v10)
  {
    await openTools();
    const r = (await RS0('#toolgrid .ib:not(.long).t-roller')).filter((q) => q.w > 0)[0];
    await tap(r, N, 1, 10, 14);
    await wait(1200); await F(4);
    await app(() => { const c = document.querySelector('.unitgrid [data-id="' + (window.__UNIT || 20) + '"]'); if (c) c.scrollIntoView({ block: 'center' }); }); await F(6);
    const u = await R('.unitgrid [data-id="' + (+(process.env.UNIT || 20)) + '"]');
    if (u) await tap(u, N, 1, 10, 12);
    await quiet(); await F(4);
    await app(() => { const a = window.__app; a.tools.roller.smooth = 1; a.tools.roller.opacity = 1; a.tools.roller.size = +(window.__RS || 46) * a.dpr; a.useColor({ r: 46, g: 104, b: 52 }, true); a.ui.refreshPads(); });
    await F(4);
    const y = +(process.env.RY || 430);
    await line(curvePts([[36, y], [120, y + 6], [240, y - 6], [326, y]], 60), N);
    await F(14);
  }
  cp(7);

  // ---------------------------------------------------------------- 10 · merge: the square and the leaves behind
  await openLayers2();
  {
    let r = await rowOf(await idx('back'));
    await tap(r, N, 1, 10, 10); await wait(400);
    const rA = await rowOf(await idx('back')), rB = await rowOf(await idx('base'));
    const rest = [rA.left + 26, rA.y, 5], tipB = [rB.left + rB.w - 34, rB.y];
    await handIn([{ k: 1, x: tipB[0], y: tipB[1] + 2, up: true }, { k: 5, x: rest[0], y: rest[1] }],
      { t: 'تحديد', h: 0 }, [{ t: 'Shift', x: rest[0] - 52, y: rest[1] + 42 }]);
    await F(16); st.hands[1].press = true; await TI('touchStart', [rest]); await F(4); await wait(500);
    st.hands[0].press = true; await F(2);
    await TI('touchStart', [rest, [tipB[0], tipB[1], 9]]); await wait(40); await TI('touchEnd', [rest]);
    st.hands[0].press = false; await F(18); await TI('touchEnd', []); st.hands[1].press = false; await F(8);
    await handOut();
    await say('two chosen ' + (await app(() => window.__app.float?.layers.length ?? 0)));
    const hd = await layersHead();
    await tap(hd[2], N, 1, 12, 22);
    await app(() => { const a = window.__app; a.doc.layers[a.doc.active].__tag = 'base'; });
    await say('merged');
    r = await rowOf(await idx('front'));
    await tap(r, N, 1, 10, 10);
  }
  await quiet(); await app(() => window.__app.commitFloat()); await F(6);
  cp(8);

  // ---------------------------------------------------------------- 11 · the tool put down; the moving cup from the device, one layer back
  await handIn([{ k: 1, x: CUP.x, y: CUP.y + 2, up: true }], W({ t: 'إيقاف', s: 'نقرتان على الكوب' }));
  await F(16); st.hands[0].press = true; await F(2); await tapAt(CUP.x, CUP.y); st.hands[0].press = false; await F(2);
  st.hands[0].press = true; await F(1); await tapAt(CUP.x, CUP.y); st.hands[0].press = false; await F(20); await handOut();
  await openLayers2();
  { const hd = await layersHead(); await tap(hd[0], N, 1, 10, 12); }
  {
    await app(() => document.querySelector('#addmenu .a-addimg').scrollIntoView({ block: 'nearest' })); await F(4);
    await tap(await R('#addmenu .a-addimg'), N, 1, 10, 10);
    const gal = await RS('#addmenu .subpick button');
    page.once('filechooser', (fc) => fc.setFiles(path.join(V, 'media2', 'shake-new.gif')));
    await tap(gal[1], N, 1, 10, 6);
    await wait(1500); await F(10);
  }
  await app(() => { const a = window.__app; a.doc.layers[a.doc.active].__tag = 'cup'; });
  await say('cup in');
  await openLayers2();
  {
    const r = await rowOf(await idx('cup')), rF = await rowOf(await idx('front'));
    await rowDrag(r, rF.y + rF.h * 0.62, { t: 'ترتيب', s: 'ضغطة مطوّلة ثم سحب', cx: 90 });
    await wait(300); await F(6);
    await say('cup back');
    const r2 = await rowOf(await idx('cup'));
    await tap(r2, N, 1, 12, 10); await wait(450); await F(4);
  }
  await quiet(); await F(4);
  {
    let q = await corners();
    console.log('cup corners', JSON.stringify(q));
    if (q) {
      const m = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
      await drag(m, [180, 322], 26, N); await handOut();
      q = await corners();
      const cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2, w = q[2][0] - q[0][0];
      const k = +(process.env.CUPW || 180) / w;
      await drag(q[2], [cx + (q[2][0] - cx) * k, cy + (q[2][1] - cy) * k], 26, N); await handOut();
      console.log('cup now', JSON.stringify(await corners()));
    }
  }
  await app(() => window.__app.commitFloat()); await F(10);
  cp(9);

  // ---------------------------------------------------------------- 12 · the words: brown, a font, ✓; size; the pen: another font; distort; Shift for perspective
  await colour(28, 0.72, 0.85, N, { r: 92, g: 54, b: 28 });
  await openLayers2();
  { const r = await rowOf(await idx('front')); await tap(r, N, 1, 10, 10); await wait(400); }
  { const hd = await layersHead(); await tap(hd[0], N, 1, 10, 12); }
  { await app(() => document.querySelector('#addmenu .acol').scrollTop = 0); await F(2); await tap(await R('#addmenu .a-text'), N, 1, 10, 8); }
  await wait(400);
  for (const ch of 'ستوديو') { await page.keyboard.type(ch); await F(3); }
  await page.keyboard.press('Enter'); await F(3);
  for (const ch of 'الفنون') { await page.keyboard.type(ch); await F(3); }
  await F(10);
  { const fonts = await RS('.textedit .fontstrip button'); await tap(fonts[2], N, 1, 12, 14); }
  { const tb = await RS('.textedit .tbar button'); await tap(tb[2], N, 1, 8, 8); await tap(tb[tb.length - 1], N, 1, 10, 10); }
  await wait(600); await F(6);
  await app(() => { const a = window.__app; const i = a.doc.layers.findIndex((l) => l.text); if (i >= 0) a.doc.layers[i].__tag = 'words'; });
  await say('words');
  await openLayers2();
  { const r = await rowOf(await idx('words')); await tap(r, N, 1, 12, 10); await wait(450); await F(4); }
  await quiet(); await F(4);
  {
    let q = await corners();
    console.log('words corners', JSON.stringify(q));
    const m = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
    await drag(m, [180, 368], 22, N); await handOut();
    q = await corners();
    const cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2, w = q[2][0] - q[0][0];
    const k = 132 / w;
    await drag(q[2], [cx + (q[2][0] - cx) * k, cy + (q[2][1] - cy) * k], 22, N); await handOut();
    // a tap on the frame: the text's own buttons; the pen: another font
    q = await corners();
    await tap(null, N, 1, 10, 10, q[2]); await wait(300); await F(4);
    const fr = await app(() => { const a = window.__app; return { tm: a.float?.textMode, d: a.float?.distort }; }); console.log('after tap', JSON.stringify(fr));
    q = await corners();
    const mid = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
    const btnAt = (p) => { const v = [p[0] - mid[0], p[1] - mid[1]], L = Math.hypot(...v) || 1; return [p[0] + (v[0] / L) * 15, p[1] + (v[1] / L) * 15]; };
    await tap(null, N, 1, 12, 10, btnAt(q[0])); await wait(600); await F(6);
    const fonts = await RS('.textedit .fontstrip button');
    console.log('edit fonts', fonts.length);
    if (fonts.length) { await tap(fonts[7], N, 1, 12, 14); const tb = await RS('.textedit .tbar button'); await tap(tb[tb.length - 1], N, 1, 10, 10); }
    await wait(700); await F(6);
    console.log('after edit', JSON.stringify(await app(() => { const a = window.__app; return { f: !!a.float, tm: a.float?.textMode, d: a.float?.distort }; })));
    // distort: the frame's buttons, then the turning one
    q = await corners();
    if (!q) { await openLayers2(); const r = await rowOf(await idx('words')); await tap(r, N, 1, 10, 8); await wait(450); await quiet(); q = await corners(); }
    {
      const fx = await app(() => ({ tm: window.__app.float?.textMode }));
      if (!fx.tm) { await tap(null, N, 1, 8, 6, q[2]); await wait(300); }
      q = await corners();
      const mid2 = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
      const b3 = ((p) => { const v = [p[0] - mid2[0], p[1] - mid2[1]], L = Math.hypot(...v) || 1; return [p[0] + (v[0] / L) * 15, p[1] + (v[1] / L) * 15]; })(q[3]);
      await tap(null, W({ t: 'تشويه', s: 'النقر على الإطار' }), 1, 14, 16, b3); await wait(300);
    }
    console.log('distort?', JSON.stringify(await app(() => ({ tm: window.__app.float?.textMode, d: window.__app.float?.distort }))));
    q = await corners();
    console.log('words q', JSON.stringify(q));
    // Shift: the bottom corners come in together, the words narrow toward the cup's foot
    const from = q[2], to = [q[2][0] - 11, q[2][1]];
    await handIn([{ k: 1, x: from[0], y: from[1], up: true }, restHand(REST1, 1)], null, [TAG1]);
    await F(14); st.hands[1].press = true; await TI('touchStart', REST1); await wait(300);
    st.hands[0].press = true; await TI('touchStart', [...REST1, [from[0], from[1], 9]]);
    for (let i = 1; i <= 18; i++) { const e = ease(i / 18), x = from[0] + (to[0] - from[0]) * e; await TI('touchMove', [...REST1, [x, from[1], 9]]); st.hands[0].x = x; await snap(); }
    await F(8); await TI('touchEnd', REST1); st.hands[0].press = false; await F(4); await TI('touchEnd', []); st.hands[1].press = false; await F(14); await handOut();
    console.log('words after', JSON.stringify(await corners()));
  }
  await app(() => window.__app.commitFloat()); await F(8);
  cp(10);

  // ---------------------------------------------------------------- 13 · the shield outside the words; the airbrush, light, a quick spray; the shield lifted
  await openLayers2();
  { const r = await rowOf(await idx('words')); await taps([r.x, r.y], 3, { t: 'درع', s: 'ثلاث نقرات' }); }
  await quiet(); await F(8);
  await say('words shield');
  await openTools();
  await pickTool(6, N);
  { const bl = await RS('#brushes .bbody .blist > *'); console.log('air brushes', bl.length); if (bl.length) await tap(bl[0], N, 1, 12, 12); }
  await quiet(); await F(4);
  await colour(45, 0.95, 0.1, N, { r: 250, g: 196, b: 48 });
  await knob('.knob2.cube', -50, 0, N);
  await app(() => { const a = window.__app; a.tools.airbrush.opacity = 0.85; a.tools.airbrush.size = 40 * a.dpr; a.ui.refreshPads(); return [a.tools.airbrush.size, a.tools.airbrush.opacity]; }).then((v) => console.log('air', v));
  // slowly, so the airbrush lays its colour: three passes through the words, gold on the letters only
  await sprayC([[104, 342], [180, 336], [256, 342]], 1, 60);
  await sprayC([[256, 340], [180, 334], [104, 340]], 1, 60);
  await sprayC([[104, 392], [180, 386], [256, 392]], 1, 60);
  await sprayC([[256, 396], [180, 390], [104, 396]], 1, 60);
  await handOut(); await F(10);
  await openLayers2();
  { const b = await R('#layers .tapshield'); if (b) await tap(b, W({ t: 'إلغاء', s: 'النقر على الدرع', cx: 90 }), 1, 14, 18); }
  await quiet(); await F(20);
  await say('done');
  cp(11);
  // ---------------------------------------------------------------- 7 · the dock away; two fingers: far, turned; full again
  {
    const d = await rect('#dock');
    await drag([d.x, d.y], [d.x, d.y + 90], 18, { t: 'إخفاء', s: 'سحب للأسفل' });
    await handOut();
    const c = [180, 310];
    const at = (dd, a) => [[c[0] - Math.cos(a) * dd, c[1] - Math.sin(a) * dd, 0], [c[0] + Math.cos(a) * dd, c[1] + Math.sin(a) * dd, 1]];
    let p = at(110, 0);
    await handIn([{ k: 1, x: p[0][0], y: p[0][1], flip: false, up: false }, { k: 1, x: p[1][0], y: p[1][1], flip: true, up: false }], W({ t: 'تصغير', s: 'وتدوير بإصبعين', cx: 180 }));
    await F(10);
    await TI('touchStart', p);
    for (let i = 1; i <= 44; i++) { const e = ease(i / 44); p = at(110 - 55 * e, -0.4 * e); await TI('touchMove', p); st.hands[0].x = p[0][0]; st.hands[0].y = p[0][1]; st.hands[1].x = p[1][0]; st.hands[1].y = p[1][1]; await snap(); }
    await TI('touchEnd', []); await F(40); await handOut();
    const pts = [[[120, 310, 0], [240, 310, 1]], [[140, 310, 0], [220, 310, 1]], [[155, 310, 0], [205, 310, 1]], [[162, 310, 0], [198, 310, 1]]];
    await handIn([{ k: 1, x: 120, y: 310, flip: false, up: false }, { k: 1, x: 240, y: 310, flip: true, up: false }], W({ t: 'ملء الشاشة', s: 'ضمّ سريع بإصبعين', cx: 180 }));
    await F(12);
    await TI('touchStart', pts[0]); for (const qq of pts.slice(1)) await TI('touchMove', qq); await TI('touchEnd', []);
    await tween(5, (e) => { st.hands[0].x = 120 + 42 * e; st.hands[1].x = 240 - 42 * e; });
    await F(40); await handOut();
    // the tools back: the little arrow where the dock went
    const tb = await R('.edgetab.dock');
    if (tb) {
      await handIn([{ k: 1, x: tb.x, y: tb.y, up: true }], W({ t: 'إظهار', s: 'النقر على السهم' }));
      await F(16); st.hands[0].press = true; await F(2); await tapAt(tb.x, tb.y); st.hands[0].press = false; await F(24); await handOut();
    }
    console.log('dock back', await app(() => !document.querySelector('#dock').classList.contains('away')));
  }
  cp(7);

  // ---------------------------------------------------------------- 8 · four fingers; a long press for PNG; kept on the device
  await app(() => { navigator.canShare = () => true; navigator.share = async () => {}; });
  await multiTap(4, [180, 300], W({ t: 'حفظ', s: 'النقر بأربعة أصابع' })); await handOut();
  await F(20);
  {
    const exps = await RS('#export button');
    const r = exps[exps.length - 1];
    await handIn([{ k: 1, x: r.x, y: r.y + 4, up: true }], W({ t: 'PNG', s: 'ضغطة مطوّلة' }));
    await F(12); st.hands[0].press = true; await TI('touchStart', [[r.x, r.y, 9]]); await F(6); await wait(700); await TI('touchEnd', []); st.hands[0].press = false; await F(16); await handOut();
  }
  await wait(1200); await F(8);
  const ch = await RS('#export .expchoice button');
  console.log('choice', ch.length);
  if (ch.length) await tap(ch[0], N, 1, 16, 24);
  await quiet(); await F(30);

  // ---------------------------------------------------------------- the broom: everything away; two fingers bring it back
  await openLayers2();
  { await app(() => document.querySelector('#layers .lrow.bg').scrollIntoView({ block: 'nearest' })); await F(4);
    const bg = await R('#layers .lrow.bg'); await tap(bg, N, 1, 10, 10); await wait(450); await F(4);
    await app(() => { const m = document.querySelector('#layers .lmenu'); if (m) m.scrollIntoView({ block: 'nearest' }); }); await F(2);
    const bb = await RS('#layers .lmenu button'); console.log('bg buttons (broom)', bb.length);
    if (bb.length >= 3) { await tap(bb[0], N, 1, 12, 26); } }
  await say('swept');
  await app(() => { const a = window.__app; if (a.resizeMode) a.endResize(); });
  await quiet(); await F(10);
  await multiTap(2, [180, 330], W({ t: 'تراجع', s: 'النقر بإصبعين' })); await handOut();
  await say('back');
  await F(16);
  // ---------------------------------------------------------------- the guide: a long press on the red hand
  await openLayers2();
  {
    const hd = await layersHead(), r = hd[1];
    await handIn([{ k: 1, x: r.x, y: r.y + 4, up: true }], W({ t: 'التعليمات', s: 'نقر مطوّل' }));
    // held long enough to be seen: a ring grows round the finger until the guide opens
    await F(14); st.hands[0].press = true; await TI('touchStart', [[r.x, r.y, 9]]);
    for (let i = 1; i <= 30; i++) { const e = ease(i / 30); st.ring = { x: r.x, y: r.y, r: 12 + 24 * e, op: 0.35 + 0.65 * e }; await F(1); }
    await wait(700); await F(10); await TI('touchEnd', []); st.hands[0].press = false; st.ring = null; await F(10); await handOut();
    await wait(900); await F(30);
    // it is a video over the work like any other: one finger carries it aside
    {
      const g = await R('.guidebox');
      if (g) {
        const from = [g.x, g.y + g.h * 0.3], to = [from[0] + 110, from[1] + 120];
        await handIn([{ k: 1, x: from[0], y: from[1], up: true }], W({ t: 'تحريك', s: 'سحب بإصبع' }));
        await F(8); st.hands[0].press = true; await TI('touchStart', [[from[0], from[1], 9]]);
        for (let i = 1; i <= 24; i++) { const e = ease(i / 24), x = from[0] + (to[0] - from[0]) * e, y = from[1] + (to[1] - from[1]) * e; await TI('touchMove', [[x, y, 9]]); st.hands[0].x = x; st.hands[0].y = y; await F(1); }
        await TI('touchEnd', []); st.hands[0].press = false; await F(10); await handOut();
      }
    }
    await F(45);
    console.log('guide open', await app(() => { const v = document.querySelector('.guidebox video'); return v ? [v.readyState, v.currentTime] : null; }));
  }
  console.log('outro', n);
  // ---------------------------------------------------------------- outro
  st.card = `<div class="vocard"><img src="${ICON}" style="width:150px;height:auto;border-radius:34px;filter:drop-shadow(0 18px 30px rgba(0,0,0,.55))">
    <h1 style="margin-top:16px">ستوديو</h1><div class="bar" style="margin-top:30px;width:auto;justify-content:center">shaari01.github.io/Studio</div></div>`;
  await tween(14, (e) => { st.cardOp = e; }); await F(75);
  console.log('frames', n);
  await browser.close();
})();
