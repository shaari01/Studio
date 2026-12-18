const { chromium } = require('playwright');
const PAINT = ['pen', 'brush', 'pastel', 'charcoal', 'paint', 'knife', 'airbrush', 'sponge', 'marker'];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 384, height: 832 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto('http://127.0.0.1:4182/'); await page.waitForFunction(() => window.__app);
  for (const t of PAINT) await page.evaluate((t) => { window.__app.setTool(t); window.__app.ui.closePanels(); }, t);
  await page.waitForTimeout(2500);
  const r = await page.evaluate(async (PAINT) => {
    const app = window.__app, doc = app.doc, W = doc.w, H = doc.h;
    const out = [];
    const ok = (name, cond, extra = '') => out.push((cond ? 'PASS ' : 'FAIL ') + name + ' ' + extra);
    // the square, on layer 0
    const S = doc.layers[0];
    const sq = { x: W * 0.25, y: H * 0.3, w: W * 0.5, h: H * 0.3 };
    S.ctx.fillStyle = '#f2e6cf'; S.ctx.beginPath(); S.ctx.roundRect(sq.x, sq.y, sq.w, sq.h, 30); S.ctx.fill(); S.touch();
    const A = doc.newLayer(1);
    const stroke = (L, t, y, wide = true) => {
      app.tool = t; app.idle = false; const set = app.set; app.color = { r: 30, g: 140, b: 60 };
      app.engine.begin(L, t, app.brush, { size: Math.max(set.size, 30), opacity: set.opacity, smooth: set.smooth, pen: app.pen }, app.inkColor(), 1, false, app.liveShield());
      for (let i = 0; i <= 50; i++) { app.engine.add({ x: W * 0.02 + i * W * 0.0192, y: y + Math.sin(i / 5) * 20, p: 0.7, tilt: 0, az: 0, t: 1000 + i * 16 }); if (i % 4 === 0) app.engine.flush(); }
      app.engine.end();
    };
    const px = (L) => L.ctx.getImageData(0, 0, W, H).data;
    // inside / outside of the square, keeping 4 px away from its soft edge (and its round corners)
    const inside = (x, y) => x > sq.x + 34 && x < sq.x + sq.w - 34 && y > sq.y + 34 && y < sq.y + sq.h - 34;
    const outside = (x, y) => x < sq.x - 4 || x > sq.x + sq.w + 4 || y < sq.y - 4 || y > sq.y + sq.h + 4;
    const count = (d, f, test) => { let n = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (f(x, y) && test(d[(y * W + x) * 4 + 3], (y * W + x) * 4)) n++; return n; };

    // 1) outer shield: work stays within the square, on another layer
    app.setShield(S, 'out');
    ok('shield is on', !!app.shield && app.shield.mode === 'out');
    for (const t of PAINT) {
      A.ctx.clearRect(0, 0, W, H);
      stroke(A, t, sq.y + sq.h / 2);
      const d = px(A);
      const outN = count(d, outside, (a) => a > 0), inN = count(d, inside, (a) => a > 0);
      ok('outer/' + t, outN === 0 && inN > 0, `out=${outN} in=${inN}`);
    }
    // 2) inner shield + eraser: the square's inside stays whole, the rest is rubbed out
    app.setShield(S, 'in');
    A.ctx.fillStyle = '#4060c0'; A.ctx.fillRect(0, 0, W, H); A.touch();
    stroke(A, 'eraser', sq.y + sq.h / 2);
    let d = px(A);
    ok('inner/eraser keeps inside', count(d, inside, (a) => a < 255) === 0, 'touched inside=' + count(d, inside, (a) => a < 255));
    ok('inner/eraser rubs outside', count(d, outside, (a) => a < 255) > 0);
    // 3) blender behind an outer shield: the outside does not change at all
    app.setShield(S, 'out');
    A.ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < 12; i++) { A.ctx.fillStyle = i % 2 ? '#d22' : '#22d'; A.ctx.fillRect(i * W / 12, 0, W / 12, H); } A.touch();
    const before = px(A);
    stroke(A, 'smudge', sq.y + sq.h / 2);
    d = px(A);
    let outChanged = 0, inChanged = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; const ch = d[i] !== before[i] || d[i + 2] !== before[i + 2] || d[i + 3] !== before[i + 3]; if (ch && outside(x, y)) outChanged++; if (ch && inside(x, y)) inChanged++; }
    ok('outer/smudge', outChanged === 0 && inChanged > 0, `outChanged=${outChanged} inChanged=${inChanged}`);
    // 4) stamps on the square's own layer: nothing lands outside it, and the square does not grow
    app.setShield(S, 'out');
    stroke(S, 'sponge', sq.y + sq.h / 2);
    stroke(S, 'sponge', sq.y + 20);
    d = px(S);
    ok('outer/sponge on its own layer', count(d, outside, (a) => a > 0) === 0, 'outside=' + count(d, outside, (a) => a > 0));
    // 5) undo takes the strokes back
    const h0 = px(S); app.undo(); app.undo(); const h1 = px(S);
    let diff = 0; for (let i = 3; i < h0.length; i += 4) if (h0[i] !== h1[i] || h0[i - 1] !== h1[i - 1]) diff++;
    ok('undo works under a shield', diff > 0);
    // 6) a ruler square laid into a layer behind an inner shield
    app.setShield(S, 'in');
    A.ctx.clearRect(0, 0, W, H); A.touch(); doc.active = doc.indexOf(A);
    app.tool = 'ruler'; app.shape = 'square'; app.idle = false;
    app.shapeDrag = { a: { x: W * 0.1, y: H * 0.2 }, b: { x: W * 0.9, y: H * 0.7 }, shift: false, alt: false };
    app.placeShape(); app.commitFloat();
    d = px(A);
    ok('inner/ruler shape', count(d, inside, (a) => a > 0) === 0 && count(d, outside, (a) => a > 0) > 0, `inside=${count(d, inside, (a) => a > 0)}`);
    app.shape = null;
    // 7) moving the shield's layer lets the shield fall; deleting it too
    app.startFloat(doc.indexOf(S)); app.float.q = app.float.q.map((p) => ({ x: p.x + 10, y: p.y })); app.commitFloat();
    ok('moving its layer lifts the shield', app.shield === null);
    app.undo();
    // 8) text under a shield turns into a picture; undo gives the words back
    const T = doc.newLayer(doc.layers.length);
    T.text = { s: 'ستوديو', font: 0, color: { r: 90, g: 50, b: 20 }, fs: 60, m: [1, 0, 0, 1, W * 0.2, H * 0.1] }; T.kind = 'text';
    T.ctx.fillStyle = '#000'; T.ctx.fillRect(W * 0.2, H * 0.1, 100, 50); T.touch(); T.drawnAt = T.version;
    app.setShield(S, 'out'); doc.active = doc.indexOf(T); app.tool = 'brush';
    const got = app.targetLayer();
    ok('text becomes a picture when painted behind a shield', got === T && !T.text && T.kind === undefined);
    app.undo();
    ok('undo brings the words back', !!T.text && T.kind === 'text');
    // 9) no room: the shield refuses with the sad face instead of failing
    const mx = doc.maxLayers; doc.maxLayers = () => doc.layers.length + 1;
    const res = app.setShield(S, 'in'); doc.maxLayers = mx;
    ok('refuses when memory is short', res === false && app.shield === null && !!document.querySelector('.sadface'));
    app.clearShield();
    return out;
  }, PAINT);
  console.log(r.join('\n')); console.log('page errors:', errs);
  await b.close();
})();
