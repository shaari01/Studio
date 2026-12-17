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
  const pickTool = async (i, word) => { const r = await rect('#toolgrid button', i); await tap(r, word, 1, 10, 14); };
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

  // ---------------------------------------------------------------- intro
  st.card = `<div class="vocard"><img src="${ICON}" style="width:180px;height:auto;border-radius:40px;filter:drop-shadow(0 18px 30px rgba(0,0,0,.55))"><h1 style="margin-top:22px">ستوديو</h1></div>`;
  await tween(14, (e) => { st.cardOp = e; }); await F(70); await tween(12, (e) => { st.cardOp = 1 - e; }); st.card = ''; await F(10);

  // ---------------------------------------------------------------- 1 · a layer named «مربع»; the square, Shift, two fingers, Shift + Alt
  await newLayer('مربع');
  cp(1);
  await openTools();
  await pickTool(10, N);
  const sq = await R('#brushes .shapegrid .stamp', 7);
  await tap(sq, N, 1, 10, 12);
  await quiet(); await F(4);
  await colour(42, 0.06, 0.04, N, { r: 243, g: 233, b: 212 });
  await app(() => { const a = window.__app; a.tools.ruler.smooth = 0.92; a.armShape('square'); });
  await shape([70, 200], [260, 330], [[60, 520, 5]], { t: 'Shift', s: 'ضغطة مطوّلة', h: 1 });
  await multiTap(2, [180, 470], W({ t: 'تراجع', s: 'النقر بإصبعين' })); await handOut();
  await app(() => { const a = window.__app; a.armShape('square'); });
  await shape([186, 318], [318, 450], [[50, 540, 5], [82, 548, 6]], { t: 'Shift + Alt', s: 'ضغطة مطوّلة بإصبعين', h: 1 }, 2);
  await dbg('square');
  cp(2);

  // ---------------------------------------------------------------- 2 · a layer named «أغصان»; fern sprays
  await newLayer('أوراق');
  await openTools();
  await pickTool(11, N);
  { const st0 = await R('#brushes .stampgrid:not(.shapegrid) > *', 10); await tap(st0, N, 1, 12, 12); }
  // the smooth rail: the stamps lie close and thick
  { const kn = await R('#brushes .stab .knob'); if (kn) await knob('#brushes .stab .knob', 40, 0, N); }
  await app(() => { const a = window.__app; a.tools.sponge.smooth = 1; });
  await quiet(); await F(4);
  await colour(125, 0.45, 0.08, N, { r: 146, g: 226, b: 150 });
  await knob('.knob2.ball', 0, -12, N);
  await app(() => { const a = window.__app; a.tools.sponge.size = 80 * a.dpr; a.tools.sponge.smooth = 1; a.ui.refreshPads(); });
  await knob('.knob2.cube', -40, 0, N);
  await app(() => { const a = window.__app; a.tools.sponge.opacity = 0.45; a.ui.refreshPads(); });
  const curve = (pts, n = 36) => path_((u) => { const k = pts.length - 1, i = Math.min(k - 1, Math.floor(u * k)), t = u * k - i; const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]; return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]; }, n);
  async function spray(pts) {
    const P = curve(pts);
    await handIn([{ k: 1, x: P[0][0], y: P[0][1], up: true }], null); await F(3); st.hands[0].press = true;
    await TI('touchStart', [[P[0][0], P[0][1], 9]]);
    for (let i = 1; i < P.length; i++) { await TI('touchMove', [[P[i][0], P[i][1], 9]]); if (i % 3 === 0) { setHand(...P[i]); await snap(); } }
    await TI('touchEnd', []); st.hands[0].press = false; setHand(...P[P.length - 1]); await F(3);
  }
  await spray([[20, 120], [120, 90], [200, 150], [330, 100]]);
  await spray([[340, 230], [260, 200], [150, 250], [30, 210]]);
  await handOut();
  await multiTap(2, [180, 540], W({ t: 'تراجع', s: 'النقر بإصبعين' })); await handOut();
  await multiTap(3, [180, 540], W({ t: 'تقدّم', s: 'النقر بثلاثة أصابع' })); await handOut();
  await spray([[30, 330], [70, 420], [20, 500]]);
  await spray([[40, 560], [150, 480], [260, 540], [345, 470]]);
  await spray([[330, 330], [300, 420]]);
  await handOut();
  await dbg('ferns');
  cp(3);

  // ---------------------------------------------------------------- 3 · merge: one row, Shift on the other, merge
  await openLayers();
  {
    let rows = await RS('#layers .lrow:not(.bg)');
    await tap(rows[0], N, 1, 10, 12);
    rows = await RS('#layers .lrow:not(.bg)');
    const rest = [rows[0].left + rows[0].w + 6, (rows[rows.length - 1].y + rows[0].y) / 2 + 40, 5];
    const rB = rows[1];
    await handIn([{ k: 1, x: rB.x + 20, y: rB.y, up: true }, { k: 1, x: rest[0], y: rest[1], up: false, flip: true }], W({ t: 'Shift', s: 'ضغطة مطوّلة', h: 1 }));
    await F(12); st.hands[1].press = true; await TI('touchStart', [rest]); await wait(300);
    st.hands[0].press = true; await F(2);
    await TI('touchStart', [rest, [rB.x + 20, rB.y, 9]]); await wait(50); await TI('touchEnd', [rest]);
    st.hands[0].press = false; await F(16); await TI('touchEnd', []); st.hands[1].press = false; await F(8);
    await handOut();
    await dbg('two chosen');
    const hd = await layersHead();
    await tap(hd[1], N, 1, 12, 24);
    await dbg('merged');
  }
  await quiet(); await app(() => window.__app.commitFloat()); await F(6);
  cp(4);

  // ---------------------------------------------------------------- 4 · the moving cup
  await openLayers();
  { const hd = await layersHead(); await tap(hd[2], N, 1, 10, 12); }
  {
    const adds = await RS('#addmenu > button');
    await tap(adds[5], N, 1, 10, 10);
    const gal = await RS('#addmenu .subpick button');
    page.once('filechooser', (fc) => fc.setFiles(path.join(V, 'media2', 'shake.gif')));
    await tap(gal[0], N, 1, 10, 6);
    await wait(1500); await F(10);
  }
  await dbg('cup');
  {
    await openLayers();
    const rws = await RS('#layers .lrow:not(.bg)');
    await tap(rws[0], N, 1, 12, 12);
    await quiet(); await F(4);
    await dbg('cup picked');
    let q = await corners();
    if (q) {
      const m = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
      await drag(m, [186, 312], 26, N); await handOut();
      q = await corners();
      const cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2, w = q[2][0] - q[0][0];
      const k = 190 / w;
      await drag(q[2], [cx + (q[2][0] - cx) * k, cy + (q[2][1] - cy) * k], 26, N); await handOut();
    }
  }
  await app(() => window.__app.commitFloat()); await F(10);
  cp(5);

  // ---------------------------------------------------------------- 5 · a long press takes the green of a leaf; the words
  {
    const at = [186, 350];
    await handIn([{ k: 1, x: at[0], y: at[1], up: true }], W({ t: 'التقاط اللون', s: 'ضغطة مطوّلة' }));
    await F(12); st.hands[0].press = true;
    await TI('touchStart', [[at[0], at[1], 3]]); await F(4); await wait(560);
    await F(20); await TI('touchEnd', []); st.hands[0].press = false; await F(14); await handOut();
  }
  await app(() => window.__app.useColor({ r: 84, g: 46, b: 20 }, true));
  await openLayers();
  { const hd = await layersHead(); await tap(hd[2], N, 1, 10, 12); }
  { const adds = await RS('#addmenu > button'); await tap(adds[1], N, 1, 10, 8); }
  await wait(400);
  for (const ch of 'أستوديو') { await page.keyboard.type(ch); await F(4); }
  await page.keyboard.press('Enter'); await F(4);
  for (const ch of 'الفنون') { await page.keyboard.type(ch); await F(4); }
  await F(12);
  { const fonts = await RS('.textedit .fontstrip button'); await tap(fonts[7], N, 1, 12, 16); }
  { const tb = await RS('.textedit .tbar button'); if (tb.length > 3) await tap(tb[2], N, 1, 8, 10); await tap(tb[tb.length - 1], N, 1, 10, 10); }
  await wait(500); await F(6);
  await dbg('text');
  {
    let q = await corners();
    if (q) {
      const m = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
      await drag(m, [184, 352], 24, N); await handOut();
      q = await corners();
      const cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2, w = q[2][0] - q[0][0];
      const k = 128 / w;
      await drag(q[2], [cx + (q[2][0] - cx) * k, cy + (q[2][1] - cy) * k], 24, N); await handOut();
    }
  }
  await app(() => window.__app.commitFloat()); await F(12);
  cp(6);

  // ---------------------------------------------------------------- 6 · two taps on the cup put the tool down
  await handIn([{ k: 1, x: CUP.x, y: CUP.y + 2, up: true }], W({ t: 'إيقاف الرسم', s: 'نقرتان على الكوب' }));
  await F(16); st.hands[0].press = true; await F(2); await tapAt(CUP.x, CUP.y); st.hands[0].press = false; await F(2);
  st.hands[0].press = true; await F(1); await tapAt(CUP.x, CUP.y); st.hands[0].press = false; await F(20); await handOut();
  await dbg('down');

  // ---------------------------------------------------------------- 7 · the dock away; two fingers: far, turned; full again
  {
    const d = await rect('#dock');
    await drag([d.x, d.y], [d.x, d.y + 90], 18, { t: 'إخفاء الأدوات', s: 'سحب للأسفل' });
    await handOut();
    const c = [180, 310];
    const at = (dd, a) => [[c[0] - Math.cos(a) * dd, c[1] - Math.sin(a) * dd, 0], [c[0] + Math.cos(a) * dd, c[1] + Math.sin(a) * dd, 1]];
    let p = at(110, 0);
    await handIn([{ k: 1, x: p[0][0], y: p[0][1], flip: false, up: false }, { k: 1, x: p[1][0], y: p[1][1], flip: true, up: false }], W({ t: 'تصغير وتدوير', s: 'بإصبعين', cx: 180 }));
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
      await handIn([{ k: 1, x: tb.x, y: tb.y, up: true }], W({ t: 'إظهار الأدوات', s: 'النقر على السهم' }));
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

  console.log('outro', n);
  // ---------------------------------------------------------------- outro
  st.card = `<div class="vocard"><img src="${ICON}" style="width:150px;height:auto;border-radius:34px;filter:drop-shadow(0 18px 30px rgba(0,0,0,.55))">
    <h1 style="margin-top:16px">ستوديو</h1><div class="bar" style="margin-top:30px;width:auto;justify-content:center">shaari01.github.io/Studio</div></div>`;
  await tween(14, (e) => { st.cardOp = e; }); await F(90);
  console.log('frames', n);
  await browser.close();
})();
