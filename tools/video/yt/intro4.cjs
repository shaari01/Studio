// The Shorts intro: the link opens in a browser, the install icon, the install sheet, the icon on the home screen, the app opens.
// node intro.cjs <workdir>  -> <workdir>/intro/%05d.jpg (1080x1920, 30 fps)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const S = process.argv[2], V = path.join(__dirname, '..');
const OUT = path.join(S, 'intro'); fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT);
const u = (f, t = 'image/png') => `data:${t};base64,` + fs.readFileSync(f).toString('base64');
const ICON = u(path.join(V, '../../public-studio/icons/icon-512.png'));
const HAND = u(path.join(V, 'hand1.png'));
const APP = u(path.join(S, 'apphome.png')), LAY = u(path.join(S, 'layout0.png'));
const F400 = u(path.join(V, 'ibm-plex-sans-arabic-arabic-400-normal.woff2'), 'font/woff2'), F700 = u(path.join(V, 'ibm-plex-sans-arabic-arabic-700-normal.woff2'), 'font/woff2');
const DUR = 8.0, FPS = 30;
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Plex; font-weight: 400; src: url(${F400}); } @font-face { font-family: Plex; font-weight: 700; src: url(${F700}); }
* { box-sizing: border-box; margin: 0; } html, body { width: 360px; height: 640px; overflow: hidden; background: #fff; font-family: Plex, system-ui, sans-serif; }
.abs { position: absolute; }
#browser { inset: 0; background: #fff; }
#chrome { left: 0; right: 0; top: 0; height: 74px; background: #f2f2f4; border-bottom: 1px solid #e2e2e6; }
#status { left: 18px; right: 18px; top: 8px; height: 14px; display: flex; justify-content: space-between; align-items: center; }
#status i { display:block; height: 7px; border-radius: 4px; background: #9a9aa2; }
#pill { left: 12px; right: 12px; top: 28px; height: 38px; border-radius: 19px; background: #fff; box-shadow: inset 0 0 0 1px #dedee3; display: flex; align-items: center; padding: 0 8px 0 14px; direction: ltr; }
#lock { width: 12px; height: 14px; margin-right: 8px; }
#url { font: 500 14.5px/1 system-ui, sans-serif; color: #26262b; white-space: nowrap; overflow: hidden; flex: 1; }
#caret { display:inline-block; width: 1.5px; height: 16px; background: #1f5fd6; vertical-align: -3px; margin-left: 1px; }
#inst { width: 30px; height: 30px; border-radius: 15px; display: grid; place-items: center; }
#prog { left: 0; top: 73px; height: 2px; background: #1f5fd6; width: 0; }
#page { left: 0; right: 0; top: 75px; bottom: 0; overflow: hidden; opacity: 0; }
#page img { width: 360px; height: 640px; display: block; margin-top: -75px; }
#dim { inset: 0; background: rgba(0,0,0,.38); opacity: 0; }
#sheet { left: 10px; right: 10px; bottom: 10px; border-radius: 26px; background: #f7f7f9; padding: 22px 20px 18px; box-shadow: 0 -10px 40px rgba(0,0,0,.25); transform: translateY(110%); }
#sheet .row { display: flex; align-items: center; gap: 14px; direction: rtl; }
#sheet .row img { width: 64px; height: 64px; filter: drop-shadow(0 3px 6px rgba(0,0,0,.22)); }
#sheet .nm { font-weight: 700; font-size: 21px; color: #1b1b1f; }
#sheet .ur { font: 400 13px/1.3 system-ui, sans-serif; color: #75757d; direction: ltr; text-align: right; }
#sheet .btns { display: flex; justify-content: center; margin-top: 22px; }
#ok { width: 150px; height: 46px; border-radius: 23px; background: #1f5fd6; display: grid; place-items: center; box-shadow: 0 4px 12px rgba(31,95,214,.35); }
#home { inset: 0; background: radial-gradient(130% 90% at 30% 10%, #3c6f86 0%, #1d3b4a 40%, #101a28 100%); opacity: 0; overflow: hidden; }
#home .g { position: absolute; width: 58px; height: 58px; border-radius: 17px; background: rgba(255,255,255,.12); box-shadow: inset 0 1px 0 rgba(255,255,255,.10); }
#home .dockbar { position: absolute; left: 14px; right: 14px; bottom: 16px; height: 84px; border-radius: 28px; background: rgba(255,255,255,.12); }
#me { position: absolute; left: 148px; top: 266px; width: 64px; height: 64px; filter: drop-shadow(0 6px 10px rgba(0,0,0,.45)); }
#me img { width: 100%; height: 100%; display: block; }
#mename { position: absolute; left: 120px; width: 120px; top: 336px; text-align: center; color: #fff; font-weight: 700; font-size: 13px; text-shadow: 0 1px 3px rgba(0,0,0,.5); }
#launch { position: absolute; overflow: hidden; opacity: 0; }
#launch img { width: 100%; height: 100%; display: block; }
#ring { position: absolute; border-radius: 50%; border: 3px solid #f2c14e; box-shadow: 0 0 0 4px rgba(242,193,78,.25), 0 0 24px rgba(242,193,78,.6); opacity: 0; }
#hand { position: absolute; width: 118px; filter: drop-shadow(0 10px 14px rgba(0,0,0,.35)); transform-origin: 0 0; opacity: 0; }
</style></head><body>
<div id="browser" class="abs">
  <div id="page" class="abs"><img src="${APP}"></div>
  <div id="chrome" class="abs">
    <div id="status" class="abs"><i style="width:34px"></i><span style="display:flex;gap:5px"><i style="width:16px"></i><i style="width:22px"></i></span></div>
    <div id="pill" class="abs">
      <svg id="lock" viewBox="0 0 12 14"><rect x="1" y="6" width="10" height="7.5" rx="1.6" fill="#5f5f66"/><path d="M3.3 6V4.3a2.7 2.7 0 0 1 5.4 0V6" fill="none" stroke="#5f5f66" stroke-width="1.5"/></svg>
      <div id="url"><span id="ut"></span><span id="caret"></span></div>
      <div id="inst"><svg width="22" height="22" viewBox="0 0 24 24"><rect x="5" y="2.5" width="14" height="19" rx="3" fill="none" stroke="#3a3a40" stroke-width="1.8"/><path d="M12 7v7.2M8.8 11.4 12 14.6l3.2-3.2" fill="none" stroke="#1f5fd6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.5 18.2h5" stroke="#3a3a40" stroke-width="1.6" stroke-linecap="round"/></svg></div>
    </div>
    <div id="prog" class="abs"></div>
  </div>
  <div id="dim" class="abs"></div>
  <div id="sheet" class="abs">
    <div class="row"><img src="${ICON}"><div><div class="nm">ستوديو الفنون</div><div class="ur">shaari01.github.io</div></div></div>
    <div class="btns"><div id="ok"><svg width="26" height="26" viewBox="0 0 24 24"><path d="M12 3.5v11M7.5 10.2 12 14.7l4.5-4.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 17.5v1.6c0 .9.7 1.6 1.6 1.6h10.8c.9 0 1.6-.7 1.6-1.6v-1.6" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg></div></div>
  </div>
</div>
<div id="home" class="abs"><div class="dockbar"></div><div id="me"><img src="${ICON}"></div><div id="mename">ستوديو الفنون</div></div>
<div id="launch"><img src="${LAY}"></div>
<div id="ring"></div><img id="hand" src="${HAND}">
</body></html>`;
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 })).newPage();
  await p.setContent(html); await p.evaluate(() => document.fonts.ready);
  await p.evaluate(() => {
    const home = document.getElementById('home');
    // a generic home screen: rows of quiet tiles, the new icon takes the free place in the middle
    for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) {
      if (r === 3 && c === 2) continue;
      const g = document.createElement('div'); g.className = 'g'; g.style.left = 28 + c * 82 + 'px'; g.style.top = 60 + r * 70 + 'px';
      if (r === 3) g.style.display = 'none';
      home.append(g);
    }
    for (let c = 0; c < 4; c++) { const g = document.createElement('div'); g.className = 'g'; g.style.left = 28 + c * 82 + 'px'; g.style.top = 551 + 'px'; home.append(g); }
  });
  const URL = 'shaari01.github.io/Studio';
  for (let f = 0; f < DUR * FPS; f++) {
    const t = f / FPS;
    await p.evaluate(({ t, URL }) => {
      const $ = (i) => document.getElementById(i), cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
      const ease = (x) => { x = cl(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
      const seg = (a, b) => cl((t - a) / (b - a));
      // URL typed, then the page loads
      const n = Math.round(URL.length * seg(0.25, 1.15));
      $('ut').textContent = URL.slice(0, n);
      $('caret').style.opacity = t < 1.3 && (Math.floor(t * 3) % 2 === 0 || t < 1.15) ? 1 : 0;
      $('prog').style.width = 360 * ease(seg(1.2, 1.75)) + 'px'; $('prog').style.opacity = t < 1.85 ? 1 : 0;
      $('page').style.opacity = ease(seg(1.4, 1.75));
      // install icon tapped
      const inst = $('inst'); inst.style.background = t > 2.3 && t < 2.6 ? 'rgba(31,95,214,.18)' : 'transparent';
      // the sheet
      const up = ease(seg(2.55, 2.95)) * (1 - ease(seg(4.05, 4.35)));
      $('sheet').style.transform = `translateY(${(1 - up) * 110}%)`; $('dim').style.opacity = up;
      $('ok').style.filter = t > 3.65 && t < 3.95 ? 'brightness(.85)' : 'none';
      // home screen; the icon arrives
      const hv = ease(seg(4.3, 4.65)); $('home').style.opacity = hv; $('browser').style.opacity = 1 - hv;
      const me = $('me'), pop = seg(4.75, 5.15);
      const s0 = pop <= 0 ? 0 : pop < .7 ? ease(pop / .7) * 1.12 : 1.12 - .12 * ease((pop - .7) / .3);
      const press = t > 5.85 && t < 6.45 ? 0.9 : 1;
      me.style.transform = `scale(${s0 * press})`; me.style.filter = press < 1 ? 'brightness(.8)' : 'none';
      $('mename').style.opacity = seg(5.0, 5.3);
      // launch: the icon grows to the whole screen, opening on the app
      const L = $('launch'), k = ease(seg(6.5, 7.25));
      const x = 148 * (1 - k), y = 266 * (1 - k), w = 64 + (360 - 64) * k, h = 64 + (640 - 64) * k;
      Object.assign(L.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', borderRadius: 15 * (1 - k) + 'px', opacity: t >= 6.5 ? cl(seg(6.5, 6.75)) : 0 });
      $('home').style.transform = `scale(${1 + .08 * k})`;
      // the hand: to the install icon, to the button, to the app icon
      const P = [[0, 200, 760], [1.75, 325, 47], [2.3, 325, 47], [2.6, 325, 47], [3.2, 200, 590], [3.65, 200, 590], [3.95, 200, 590], [4.6, 186, 460], [5.45, 188, 318], [6.45, 188, 318], [6.9, 230, 760]];
      let hx = 200, hy = 760;
      for (let i = 0; i < P.length - 1; i++) if (t >= P[i][0] && t <= P[i + 1][0]) { const e = ease((t - P[i][0]) / (P[i + 1][0] - P[i][0])); hx = P[i][1] + (P[i + 1][1] - P[i][1]) * e; hy = P[i][2] + (P[i + 1][2] - P[i][2]) * e; }
      if (t > P[P.length - 1][0]) { hx = 230; hy = 760; }
      const down = (t > 2.3 && t < 2.6) || (t > 3.65 && t < 3.95) || (t > 5.85 && t < 6.45);
      const H = $('hand'), sc = 118 / 378, tx = 374 * sc, ty = 56 * sc, ps = down ? .93 : 1;
      // finger up: rotate -90deg about the fingertip
      H.style.opacity = t > 1.6 && t < 6.45 ? 1 : t >= 6.45 && t < 6.7 ? 1 - (t - 6.45) / .25 : 0;
      H.style.transform = `translate(${hx}px, ${hy}px) rotate(-90deg) scale(${ps}) translate(${-tx}px, ${-ty}px)`;
      // the ring grows under the finger while it is down
      const R = $('ring'); let rr = 0, ro = 0;
      for (const [a, b] of [[2.3, 2.6], [3.65, 3.95], [5.85, 6.45]]) if (t > a && t < b + .15) { const q = cl((t - a) / (b - a)); rr = 12 + 22 * q; ro = t > b ? 1 - (t - b) / .15 : 1; }
      Object.assign(R.style, { left: hx - rr + 'px', top: hy - rr + 'px', width: 2 * rr + 'px', height: 2 * rr + 'px', opacity: ro });
    }, { t, URL });
    await p.screenshot({ path: path.join(OUT, String(f).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 93 });
  }
  await b.close();
})();
