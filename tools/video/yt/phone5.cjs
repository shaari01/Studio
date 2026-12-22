// v5: the taps follow the current layout (insert first in the layers' head, the inserts in one column, scrolled to the sound).
// Inside the phone (720x1280): the phone's home screen, the app icon pressed, the app opens; layers -> insert -> sound.
// node phone.cjs <workdir> -> <workdir>/phone/%05d.jpg, absolute times T0..T1 (s) of the Shorts video
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const S = process.argv[2], V = path.join(__dirname, '..');
const OUT = path.join(S, 'phone'); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT);
const u = (f, t = 'image/png') => `data:${t};base64,` + fs.readFileSync(f).toString('base64');
const ICON = u(path.join(V, '../../public-studio/icons/icon-512.png')); // the app's own icon, transparent, as on every screen
const HAND = u(path.join(V, 'hand1.png'));
const F700 = u(path.join(V, 'ibm-plex-sans-arabic-arabic-700-normal.woff2'), 'font/woff2');
const T0 = 4.1, T1 = 11.4, FPS = 30;
const CSS = `
@font-face { font-family: YtPlex; font-weight: 700; src: url(${F700}); }
#install, #toast { display: none !important; }
#yt { position: fixed; inset: 0; z-index: 99999; pointer-events: none; }
#yt-home { position: absolute; inset: 0; background: radial-gradient(130% 90% at 30% 10%, #3c6f86 0%, #1d3b4a 40%, #101a28 100%); overflow: hidden; }
#yt-home .g { position: absolute; width: 58px; height: 58px; border-radius: 17px; background: rgba(255,255,255,.12); box-shadow: inset 0 1px 0 rgba(255,255,255,.10); }
#yt-home .dk { position: absolute; left: 14px; right: 14px; bottom: 16px; height: 84px; border-radius: 28px; background: rgba(255,255,255,.12); }
#yt-me { position: absolute; left: 110px; top: 228px; width: 58px; height: 58px; filter: drop-shadow(0 4px 6px rgba(0,0,0,.4)); }
#yt-me img { width: 100%; height: 100%; display: block; }
#yt-home .lb { position: absolute; width: 34px; height: 5px; border-radius: 3px; background: rgba(255,255,255,.22); }
#yt-name { position: absolute; left: 89px; width: 100px; top: 289px; text-align: center; color: #fff; font: 700 11px YtPlex, sans-serif; text-shadow: 0 1px 3px rgba(0,0,0,.5); direction: rtl; }
#yt-launch { position: absolute; overflow: hidden; opacity: 0; }
#yt-launch img { width: 100%; height: 100%; display: block; }
#yt-ring { position: absolute; border-radius: 50%; border: 3px solid #f2c14e; box-shadow: 0 0 0 4px rgba(242,193,78,.25), 0 0 24px rgba(242,193,78,.6); opacity: 0; }
#yt-hand { position: absolute; left: 0; top: 0; width: 118px; filter: drop-shadow(0 10px 14px rgba(0,0,0,.35)); transform-origin: 0 0; opacity: 0; }`;
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message));
  p.on('filechooser', () => {}); // the sound is shown under the phone instead
  await p.addInitScript(() => { Element.prototype.requestFullscreen = function () { return Promise.resolve(); }; try { screen.orientation.lock = () => Promise.resolve(); } catch {} });
  await p.goto('http://localhost:4180/'); await p.waitForFunction(() => window.__app);
  await p.addStyleTag({ content: CSS });
  await p.waitForTimeout(1200);
  const APP = 'data:image/png;base64,' + (await p.screenshot()).toString('base64');
  await p.evaluate(({ ICON, HAND, APP }) => {
    const yt = document.createElement('div'); yt.id = 'yt';
    yt.innerHTML = `<div id="yt-home"><div class="dk"></div><div id="yt-me"><img src="${ICON}"></div><div id="yt-name">ستوديو</div></div>
      <div id="yt-launch"><img src="${APP}"></div><div id="yt-ring"></div><img id="yt-hand" src="${HAND}">`;
    document.body.append(yt);
    const home = document.getElementById('yt-home');
    for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) { if (r === 2 && c === 1) continue; const g = document.createElement('div'); g.className = 'g'; g.style.left = 28 + c * 82 + 'px'; g.style.top = 56 + r * 86 + 'px'; home.append(g); const l = document.createElement('div'); l.className = 'lb'; l.style.left = 40 + c * 82 + 'px'; l.style.top = 122 + r * 86 + 'px'; home.append(l); }
    for (let c = 0; c < 4; c++) { const g = document.createElement('div'); g.className = 'g'; g.style.left = 28 + c * 82 + 'px'; g.style.top = '551px'; home.append(g); }
  }, { ICON, HAND, APP });
  await p.evaluate(() => document.fonts.ready);
  // presses: [down, up, x, y, real tap on release]
  const PR = [[5.9, 6.5, 141, 270, false], [7.75, 8.0, 324, 609, true], [8.7, 8.95, 244, 431, true], [9.6, 10.0, 197, 512, true]];
  const P = [[T0, 230, 760], [5.15, 230, 760], [5.6, 141, 270], [6.5, 141, 270], [6.75, 250, 760], [7.2, 250, 760], [7.6, 324, 609], [8.0, 324, 609], [8.55, 244, 431], [8.95, 244, 431], [9.45, 197, 512], [10.0, 197, 512], [10.6, 120, 780]];
  const done = new Set();
  for (let f = 0; f < Math.round((T1 - T0) * FPS); f++) {
    const t = T0 + f / FPS;
    for (const [i, pr] of PR.entries()) if (pr[4] && t >= pr[1] && !done.has(i)) { done.add(i); await p.touchscreen.tap(pr[2], pr[3]); }
    await p.evaluate(({ t, P, PR }) => {
      const $ = (i) => document.getElementById(i), cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
      const ease = (x) => { x = cl(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
      const seg = (a, b) => cl((t - a) / (b - a));
      { const ac = document.querySelector('#addmenu.open .acol'); if (ac && t > 9.0 && t < 9.6) ac.scrollTop = (ac.scrollHeight - ac.clientHeight) * ease(seg(9.0, 9.4)); }
      const pop = seg(5.0, 5.4), s0 = pop <= 0 ? 0 : pop < .7 ? ease(pop / .7) * 1.12 : 1.12 - .12 * ease((pop - .7) / .3);
      const press = t > PR[0][0] && t < PR[0][1] ? .9 : 1;
      $('yt-me').style.transform = `scale(${s0 * press})`; $('yt-me').style.filter = press < 1 ? 'brightness(.8) drop-shadow(0 4px 6px rgba(0,0,0,.4))' : 'drop-shadow(0 4px 6px rgba(0,0,0,.4))';
      $('yt-name').style.opacity = seg(5.25, 5.5);
      const k = ease(seg(6.5, 7.2)), L = $('yt-launch');
      Object.assign(L.style, { left: 110 * (1 - k) + 'px', top: 228 * (1 - k) + 'px', width: 58 + 302 * k + 'px', height: 58 + 582 * k + 'px', borderRadius: 17 * (1 - k) + 'px', opacity: t >= 6.5 && t < 7.25 ? seg(6.5, 6.7) : 0 });
      $('yt-home').style.display = t < 7.2 ? '' : 'none';
      $('yt-home').style.transform = `scale(${1 + .08 * k})`;
      let hx = P[0][1], hy = P[0][2];
      for (let i = 0; i < P.length - 1; i++) if (t >= P[i][0] && t <= P[i + 1][0]) { const e = ease((t - P[i][0]) / (P[i + 1][0] - P[i][0])); hx = P[i][1] + (P[i + 1][1] - P[i][1]) * e; hy = P[i][2] + (P[i + 1][2] - P[i][2]) * e; }
      if (t > P[P.length - 1][0]) { hx = P[P.length - 1][1]; hy = P[P.length - 1][2]; }
      const down = PR.some(([a, b]) => t > a && t < b);
      const H = $('yt-hand'), sc = 118 / 378, tx = 374 * sc, ty = 56 * sc;
      H.style.opacity = t < 5.15 || t > 10.55 ? 0 : 1;
      H.style.transform = `translate(${hx}px, ${hy}px) rotate(-90deg) scale(${down ? .93 : 1}) translate(${-tx}px, ${-ty}px)`;
      const R = $('yt-ring'); let rr = 0, ro = 0;
      for (const [a, b] of PR) if (t > a && t < b + .15) { rr = 12 + 22 * cl((t - a) / (b - a)); ro = t > b ? 1 - (t - b) / .15 : 1; }
      Object.assign(R.style, { left: hx - rr + 'px', top: hy - rr + 'px', width: 2 * rr + 'px', height: 2 * rr + 'px', opacity: ro });
    }, { t, P, PR });
    await p.screenshot({ path: path.join(OUT, String(f).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 93 });
  }
  await b.close();
})();
