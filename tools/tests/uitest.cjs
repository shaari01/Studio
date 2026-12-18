const { chromium } = require('playwright');
const SHOTS = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { Element.prototype.requestFullscreen = () => Promise.resolve(); });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto('http://127.0.0.1:4182/'); await page.waitForFunction(() => window.__app);
  await page.waitForTimeout(800);
  const cdp = await ctx.newCDPSession(page);
  const pts = new Map();
  const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...pts.values()] });
  const down = async (id, x, y) => { pts.set(id, { x, y, id }); await send('touchStart'); };
  const move = async (id, x, y) => { pts.set(id, { x, y, id }); await send('touchMove'); };
  const up = async (id) => { pts.delete(id); await send(pts.size ? 'touchEnd' : 'touchEnd'); };
  const tap = async (x, y, id = 1) => { await down(id, x, y); await page.waitForTimeout(40); await up(id); };
  const out = []; const ok = (n, c, e = '') => out.push((c ? 'PASS ' : 'FAIL ') + n + ' ' + e);
  // a square and a stripe of colour, then many layers so the list scrolls
  await page.evaluate(() => {
    const app = window.__app, doc = app.doc, W = doc.w, H = doc.h, S = doc.layers[0];
    S.ctx.fillStyle = '#f2e6cf'; S.ctx.beginPath(); S.ctx.roundRect(W * 0.2, H * 0.28, W * 0.6, H * 0.3, 34); S.ctx.fill(); S.name = 'مربع'; S.touch();
    for (let i = 0; i < 11; i++) { const l = doc.newLayer(doc.layers.length); l.ctx.fillStyle = `hsl(${i * 33},70%,55%)`; l.ctx.fillRect(10 + i * 25, H * 0.75, 22, 60); l.touch(); }
    doc.active = 0; doc.emit('layers');
  });
  // open the layers
  const easel = await page.evaluate(() => { const r = window.__app.ui.layersBtn.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await tap(easel.x, easel.y); await page.waitForTimeout(400);
  const rows = () => page.evaluate(() => [...document.querySelectorAll('#layers .lrow:not(.bg)')].map((r) => { const b = r.getBoundingClientRect(); return { x: b.x + b.width * 0.45, y: b.y + b.height / 2, top: b.top, bottom: b.bottom }; }));
  const order = () => page.evaluate(() => window.__app.doc.layers.map((l) => l.id).join(','));
  const scrollTop = () => page.evaluate(() => document.querySelector('#layers .llist').scrollTop);
  const listBox = await page.evaluate(() => { const b = document.querySelector('#layers .llist').getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; });
  let R = await rows();
  ok('list opens with rows', R.length === 12, 'rows=' + R.length + ' list ' + JSON.stringify(listBox));
  // 1) a swipe scrolls and moves nothing
  const o0 = await order(), s0 = await scrollTop();
  const st = { x: 204 + 160 * 0.4, y: listBox.top + (listBox.bottom - listBox.top) * 0.8 };
  console.log('swipe starts on', await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e.tagName + '.' + e.className; }, [st.x, st.y]));
  await down(1, st.x, st.y);
  for (let i = 1; i <= 12; i++) { await move(1, st.x, st.y - i * 18); await page.waitForTimeout(16); }
  await up(1); await page.waitForTimeout(500);
  const s1 = await scrollTop(), o1 = await order();
  ok('swipe scrolls the list', s1 !== s0, `scrollTop ${s0} -> ${s1}`);
  ok('swipe moves no layer', o1 === o0);
  // 2) held a moment, then dragged: the layer moves
  R = await rows();
  const v2 = R.filter((r) => r.y > listBox.top + 30 && r.y < listBox.bottom - 60);
  const r0 = v2[0];
  await down(1, r0.x, r0.y); await page.waitForTimeout(520);
  const armed = await page.evaluate(() => !!document.querySelector('#layers .lrow.armed'));
  for (let i = 1; i <= 8; i++) { await move(1, r0.x, r0.y + i * 14); await page.waitForTimeout(16); }
  await up(1); await page.waitForTimeout(400);
  const o2 = await order();
  ok('hold lifts the layer', armed);
  ok('hold + drag moves the layer', o2 !== o1);
  await page.evaluate(() => { const d = window.__app.doc; d.layers.sort((a, b) => a.id - b.id); d.active = 0; d.emit('layers'); window.__app.ui.refreshLayers(); });
  // find the square's row (bottom of the list)
  const sqRow = async () => { await page.evaluate(() => { const L = document.querySelector('#layers .llist'); L.scrollTop = L.scrollHeight; }); await page.waitForTimeout(150); const R = await rows(); return R[R.length - 1]; };
  // 3) one tap on the chosen layer opens its menu (after a breath)
  let q = await sqRow();
  await tap(q.x, q.y); await page.waitForTimeout(500);
  q = await sqRow(); await tap(q.x, q.y);
  const menuSoon = await page.evaluate(() => document.querySelectorAll('#layers .llist > :not(.lrow)').length);
  await page.waitForTimeout(450);
  const menuLater = await page.evaluate(() => document.querySelectorAll('#layers .llist > :not(.lrow)').length);
  ok('single tap on the chosen layer: menu opens', menuLater > 0, `before=${menuSoon} after=${menuLater}`);
  await tap(q.x, q.y); await page.waitForTimeout(450); // closes it again
  // 4) two taps: inner shield
  q = await sqRow();
  await tap(q.x, q.y); await page.waitForTimeout(120); await tap(q.x, q.y); await page.waitForTimeout(500);
  let sh = await page.evaluate(() => window.__app.shield && window.__app.shield.mode);
  ok('two taps: inner shield', sh === 'in', 'mode=' + sh);
  ok('badge shown (in)', await page.evaluate(() => !!document.querySelector('#layers .tapshield.in')));
  ok('no menu after two taps', await page.evaluate(() => document.querySelectorAll('#layers .llist > :not(.lrow)').length === 0));
  if (SHOTS) {
    await page.screenshot({ path: SHOTS + '/1-inner-list.png' });
    await page.evaluate(() => window.__app.ui.closePanels()); await page.waitForTimeout(300);
    await page.screenshot({ path: SHOTS + '/2-inner-paper.png' });
    await tap(easel.x, easel.y); await page.waitForTimeout(400);
  }
  // 5) three taps: outer shield
  q = await sqRow();
  await tap(q.x, q.y); await page.waitForTimeout(110); await tap(q.x, q.y); await page.waitForTimeout(110); await tap(q.x, q.y); await page.waitForTimeout(450);
  sh = await page.evaluate(() => window.__app.shield && window.__app.shield.mode);
  ok('three taps: outer shield', sh === 'out', 'mode=' + sh);
  ok('badge shown (out)', await page.evaluate(() => !!document.querySelector('#layers .tapshield.out')));
  if (SHOTS) {
    await page.screenshot({ path: SHOTS + '/3-outer-list.png' });
    await page.evaluate(() => window.__app.ui.closePanels()); await page.waitForTimeout(300);
    // stamps with the sponge, with a real finger, across the square
    await page.evaluate(() => { window.__app.setTool('sponge'); window.__app.ui.closePanels(); window.__app.color = { r: 46, g: 140, b: 70 }; window.__app.doc.active = 0; window.__app.tools.sponge.size = 60; window.__app.tools.sponge.smooth = 1; });
    await page.waitForTimeout(1500);
    for (const yy of [0.33, 0.43, 0.53]) {
      await down(1, 20, 832 * yy);
      for (let i = 1; i <= 30; i++) { await move(1, 20 + i * 11.5, 832 * yy + Math.sin(i / 3) * 25); await page.waitForTimeout(16); }
      await up(1); await page.waitForTimeout(150);
    }
    await page.waitForTimeout(300);
    await page.screenshot({ path: SHOTS + '/4-outer-sponge.png' });
    await page.evaluate(() => { const v = document.getElementById('veil'); v.style.display = 'none'; }); await page.waitForTimeout(100);
    await page.screenshot({ path: SHOTS + '/5-outer-sponge-noveil.png' });
    await page.evaluate(() => { document.getElementById('veil').style.display = ''; });
    await tap(easel.x, easel.y); await page.waitForTimeout(400);
  }
  // 6) a tap on the badge lifts the shield
  const bd = await page.evaluate(() => { const L = document.querySelector('#layers .llist'); L.scrollTop = L.scrollHeight; const r = document.querySelector('#layers .tapshield').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.waitForTimeout(150);
  await tap(bd.x, bd.y); await page.waitForTimeout(300);
  ok('tap on the badge lifts the shield', await page.evaluate(() => window.__app.shield === null && !document.getElementById('veil') && !document.querySelector('.tapshield')));
  // 7) Shift: a finger held on one layer, a tap on another, both chosen
  q = await sqRow(); await tap(q.x, q.y); await page.waitForTimeout(400);
  const R7 = await rows(); const other = R7[R7.length - 2];
  await down(1, q.x, q.y); await page.waitForTimeout(500); await tap(other.x, other.y, 2); await page.waitForTimeout(100); await up(1); await page.waitForTimeout(500);
  const sel = await page.evaluate(() => window.__app.float ? window.__app.float.layers.length : 0);
  ok('held finger + tap = both chosen (Shift)', sel === 2, 'chosen=' + sel);
  ok('no shield from the Shift taps', await page.evaluate(() => window.__app.shield === null));
  console.log(out.join('\n')); console.log('page errors:', errs);
  await b.close();
})();
