// Same strokes, every tool, on the old and the new build, with no shield: the pixels must be identical.
const { chromium } = require('playwright');
const TOOLS = ['pen', 'brush', 'pastel', 'charcoal', 'paint', 'knife', 'airbrush', 'sponge', 'marker', 'smudge', 'eraser'];
async function run(port) {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 384, height: 832 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/`); await page.waitForFunction(() => window.__app);
  for (const t of TOOLS) { await page.evaluate((t) => { window.__app.setTool(t); window.__app.ui.closePanels(); }, t); }
  await page.waitForTimeout(2500);
  const out = await page.evaluate(async (TOOLS) => {
    const app = window.__app, doc = app.doc, L = doc.layers[0];
    // a coloured ground so the eraser and the blender have something to work on
    const g = L.ctx; const gr = g.createLinearGradient(0, 0, doc.w, doc.h); gr.addColorStop(0, '#e33'); gr.addColorStop(1, '#33e');
    g.fillStyle = gr; g.fillRect(doc.w * 0.1, doc.h * 0.1, doc.w * 0.5, doc.h * 0.6); L.touch();
    const res = {};
    let k = 0;
    for (const t of TOOLS) {
      app.tool = t; app.idle = false;
      const set = app.set;
      app.color = { r: 20 + k * 20, g: 120, b: 200 - k * 15 };
      app.engine.begin(L, t, app.brush, { size: set.size, opacity: set.opacity, smooth: set.smooth, pen: app.pen }, app.inkColor(), 1, false);
      const y = doc.h * (0.12 + k * 0.07);
      for (let i = 0; i <= 60; i++) {
        app.engine.add({ x: doc.w * 0.05 + i * doc.w * 0.014, y: y + Math.sin(i / 6) * 25, p: 0.5 + 0.4 * Math.sin(i / 9), tilt: 0, az: 0, t: 1000 + i * 16 });
        if (i % 5 === 0) app.engine.flush();
      }
      app.engine.end();
      const d = L.ctx.getImageData(0, 0, doc.w, doc.h).data;
      let h = 2166136261; for (let i = 0; i < d.length; i += 7) { h ^= d[i]; h = Math.imul(h, 16777619); }
      res[t] = h >>> 0; k++;
    }
    return { res, w: doc.w, h: doc.h };
  }, TOOLS);
  await b.close();
  return { ...out, errs };
}
(async () => {
  const a = await run(4181), b = await run(4182), a2 = await run(4181);
  console.log('size', a.w, a.h, 'errors', a.errs, b.errs);
  for (const t of Object.keys(a.res)) console.log(t.padEnd(9), a.res[t] === b.res[t] ? 'SAME' : 'DIFF', a.res[t] === a2.res[t] ? '(old twice: same)' : '(old twice: differs)');
})();
