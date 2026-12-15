// Screen recording (Studio), for lessons and for showing a way of drawing: the paper and everything done on it,
// the artist's voice, the sound of a playing video or music, the front camera in a round window, and a pen
// that writes on the screen itself. A small bar holds record, pause, camera, pen, and stop.
// Where the browser can record the screen itself (a computer), it does; on a phone the page cannot reach the
// phone's own recorder, so the app records its own screen: the paper, the fingers' touches, the camera and the pen.
import type { App } from './app';
import { deliver } from './exporter';

const el = (tag: string, cls = '', html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
const svg = (b: string) => `<svg viewBox="0 0 48 48" aria-hidden="true">${b}</svg>`;
const IC = {
  rec: svg('<circle cx="24" cy="24" r="17" fill="#fff" opacity=".18"/><circle cx="24" cy="24" r="11" fill="#ff3b30"/>'),
  stop: svg('<rect x="13" y="13" width="22" height="22" rx="5" fill="#f2f2f4"/>'),
  pause: svg('<rect x="14" y="12" width="7" height="24" rx="2.5" fill="#f2f2f4"/><rect x="27" y="12" width="7" height="24" rx="2.5" fill="#f2f2f4"/>'),
  play: svg('<path d="M17 12 L36 24 L17 36 Z" fill="#f2f2f4" stroke="#f2f2f4" stroke-width="3" stroke-linejoin="round"/>'),
  cam: svg('<circle cx="24" cy="18" r="8" fill="none" stroke="#f2f2f4" stroke-width="3.5"/><path d="M9 39 c2-9 9-12 15-12 s13 3 15 12" fill="none" stroke="#f2f2f4" stroke-width="3.5" stroke-linecap="round"/>'),
  pen: svg('<path d="M12 36 l3-10 L31 10 l7 7 L22 33 Z" fill="none" stroke="#f2f2f4" stroke-width="3.2" stroke-linejoin="round"/><path d="M27 14 l7 7" stroke="#f2f2f4" stroke-width="3.2"/><path d="M10 40 h14" stroke="#ff9f0a" stroke-width="3.5" stroke-linecap="round"/>'),
  close: svg('<path d="M15 15 L33 33 M33 15 L15 33" stroke="#f2f2f4" stroke-width="4" stroke-linecap="round"/>'),
  share: svg('<path d="M24 8 v22 M15 16 l9-9 9 9" fill="none" stroke="#f2f2f4" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 24 v13 a3 3 0 0 0 3 3 h18 a3 3 0 0 0 3-3 v-13" fill="none" stroke="#f2f2f4" stroke-width="3.5" stroke-linecap="round"/>'),
  save: `<img class="pic" src="ui/s-mp4.webp" alt="" draggable="false">`,
};

function pickType() {
  const R = (window as any).MediaRecorder;
  if (!R) return '';
  for (const t of ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'])
    if (R.isTypeSupported?.(t)) return t;
  return '';
}

let open = false;
const sources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();

export function openRecorder(app: App) {
  if (open) return;
  if (!(window as any).MediaRecorder) { alert('هذا المتصفح لا يتيح تسجيل الشاشة.'); return; }
  open = true;

  const bar = el('div', 'recbar');
  const time = el('span', 'rtime', '0:00');
  const bRec = el('button', 'rb rec', IC.rec), bPause = el('button', 'rb', IC.pause), bCam = el('button', 'rb', IC.cam), bPen = el('button', 'rb', IC.pen), bClose = el('button', 'rb', IC.close);
  bPause.classList.add('off');
  bar.append(bClose, bPen, bCam, bPause, time, bRec);
  bar.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.body.append(bar);

  // the pen on the glass: it writes over everything, and its lines go when it is put away
  const ink = el('canvas', 'recink') as HTMLCanvasElement;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const sizeInk = () => { ink.width = Math.round(innerWidth * dpr); ink.height = Math.round(innerHeight * dpr); };
  sizeInk();
  const ig = ink.getContext('2d')!;
  document.body.append(ink);
  let penOn = false, last: { x: number; y: number } | null = null;
  ink.addEventListener('pointerdown', (e) => { if (!penOn) return; e.stopPropagation(); ink.setPointerCapture(e.pointerId); last = { x: e.clientX, y: e.clientY }; dot(e.clientX, e.clientY); });
  ink.addEventListener('pointermove', (e) => {
    if (!penOn || !last || !ink.hasPointerCapture(e.pointerId)) return;
    ig.lineCap = ig.lineJoin = 'round'; ig.strokeStyle = '#ff9f0a'; ig.lineWidth = 5 * dpr;
    ig.shadowColor = 'rgba(0,0,0,.35)'; ig.shadowBlur = 3 * dpr;
    ig.beginPath(); ig.moveTo(last.x * dpr, last.y * dpr); ig.lineTo(e.clientX * dpr, e.clientY * dpr); ig.stroke();
    last = { x: e.clientX, y: e.clientY };
  });
  ink.addEventListener('pointerup', () => { last = null; });
  const dot = (x: number, y: number) => { ig.fillStyle = '#ff9f0a'; ig.beginPath(); ig.arc(x * dpr, y * dpr, 2.5 * dpr, 0, Math.PI * 2); ig.fill(); };
  const setPen = (on: boolean) => {
    penOn = on; bPen.classList.toggle('on', on); ink.classList.toggle('on', on);
    if (!on) ig.clearRect(0, 0, ink.width, ink.height);
  };
  bPen.addEventListener('click', () => setPen(!penOn));

  // the front camera, in a round window that can be moved
  const camBox = el('div', 'reccam'), camVid = el('video') as HTMLVideoElement;
  camVid.muted = true; camVid.playsInline = true; camVid.autoplay = true;
  camBox.append(camVid);
  let camStream: MediaStream | null = null;
  {
    let grab: { dx: number; dy: number } | null = null;
    camBox.addEventListener('pointerdown', (e) => { e.stopPropagation(); camBox.setPointerCapture(e.pointerId); const r = camBox.getBoundingClientRect(); grab = { dx: e.clientX - r.left, dy: e.clientY - r.top }; });
    camBox.addEventListener('pointermove', (e) => {
      if (!grab) return;
      camBox.style.left = Math.max(0, Math.min(innerWidth - camBox.offsetWidth, e.clientX - grab.dx)) + 'px';
      camBox.style.top = Math.max(0, Math.min(innerHeight - camBox.offsetHeight, e.clientY - grab.dy)) + 'px';
      camBox.style.right = camBox.style.bottom = 'auto';
    });
    camBox.addEventListener('pointerup', () => { grab = null; });
  }
  const setCam = async (on: boolean) => {
    if (on) {
      try {
        camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } }, audio: false });
        camVid.srcObject = camStream; document.body.append(camBox); camVid.play().catch(() => {});
      } catch { camStream = null; }
    } else {
      camStream?.getTracks().forEach((t) => t.stop()); camStream = null; camBox.remove();
    }
    bCam.classList.toggle('on', !!camStream);
  };
  bCam.addEventListener('click', () => setCam(!camStream));

  // the fingers' touches, shown as soft rings in the film (a phone recording cannot show the tools themselves)
  const touches: { x: number; y: number; t: number }[] = [];
  const onTouch = (e: PointerEvent) => { if (rec) touches.push({ x: e.clientX, y: e.clientY, t: performance.now() }); };
  addEventListener('pointerdown', onTouch, true);
  addEventListener('pointermove', (e) => { if (rec && e.buttons) onTouch(e); }, true);

  let rec: MediaRecorder | null = null, chunks: Blob[] = [], t0 = 0, paused = 0, pausedAt = 0, raf = 0, screen: MediaStream | null = null, mic: MediaStream | null = null;
  let actx: AudioContext | null = null;
  const type = pickType();

  const tick = () => {
    if (!rec) return;
    const now = performance.now(), s = Math.floor(((pausedAt || now) - t0 - paused) / 1000);
    time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const timer = setInterval(tick, 250);

  // the film of the app's own screen
  const film = el('canvas') as HTMLCanvasElement;
  const compose = () => {
    const src = app.canvas, k = Math.min(1, 1920 / Math.max(src.width, src.height));
    const W = Math.round((src.width * k) / 2) * 2, H = Math.round((src.height * k) / 2) * 2;
    if (film.width !== W || film.height !== H) { film.width = W; film.height = H; }
    const g = film.getContext('2d')!;
    g.drawImage(src, 0, 0, W, H);
    const sx = W / innerWidth, sy = H / innerHeight;
    if (penOn) g.drawImage(ink, 0, 0, W, H);
    // touches
    const now = performance.now();
    while (touches.length && now - touches[0].t > 500) touches.shift();
    for (const p of touches) {
      const a = 1 - (now - p.t) / 500;
      g.strokeStyle = `rgba(255,255,255,${0.75 * a})`; g.fillStyle = `rgba(255,255,255,${0.18 * a})`; g.lineWidth = 2 * sx;
      g.beginPath(); g.arc(p.x * sx, p.y * sy, 16 * sx, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    // the camera window
    if (camStream && camVid.videoWidth) {
      const r = camBox.getBoundingClientRect(), cx = (r.left + r.width / 2) * sx, cy = (r.top + r.height / 2) * sy, R = (r.width / 2) * sx;
      const vw = camVid.videoWidth, vh = camVid.videoHeight, m = Math.min(vw, vh);
      g.save(); g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
      g.translate(cx, cy); g.scale(-1, 1); // a mirror, as the window shows it
      g.drawImage(camVid, (vw - m) / 2, (vh - m) / 2, m, m, -R, -R, R * 2, R * 2);
      g.restore();
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 3 * sx; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    }
    raf = requestAnimationFrame(compose);
  };

  const start = async () => {
    const tracks: MediaStreamTrack[] = [];
    const touch = matchMedia('(pointer: coarse)').matches;
    const md = navigator.mediaDevices as any;
    if (!touch && md?.getDisplayMedia) {
      // a computer: the screen itself, with the tools
      try { screen = await md.getDisplayMedia({ video: { frameRate: 30 }, audio: true, preferCurrentTab: true, selfBrowserSurface: 'include' }); }
      catch { screen = null; }
    }
    if (screen) tracks.push(...screen.getVideoTracks());
    else {
      compose();
      tracks.push(...film.captureStream(30).getVideoTracks());
    }
    // the voice and the sound of what plays on the paper, mixed into one
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch { mic = null; }
    try {
      actx = new AudioContext(); actx.resume().catch(() => {});
      const dest = actx.createMediaStreamDestination();
      if (mic) actx.createMediaStreamSource(mic).connect(dest);
      if (screen?.getAudioTracks().length) actx.createMediaStreamSource(screen).connect(dest);
      else for (const l of app.doc.layers) {
        const el = l.media?.el;
        if (!el || l.media!.kind === 'anim') continue;
        try {
          let s = sources.get(el);
          if (!s) { const c = new AudioContext(); c.resume().catch(() => {}); s = c.createMediaElementSource(el); sources.set(el, s); s.connect(c.destination); }
          // the element's own sound graph lives in its context: carried over through a stream
          const tap = (s.context as AudioContext).createMediaStreamDestination(); s.connect(tap);
          actx.createMediaStreamSource(tap.stream).connect(dest);
        } catch { /* already taken elsewhere */ }
      }
      tracks.push(...dest.stream.getAudioTracks());
    } catch { if (mic) tracks.push(...mic.getAudioTracks()); }

    chunks = [];
    try { rec = new MediaRecorder(new MediaStream(tracks), type ? { mimeType: type, videoBitsPerSecond: 6e6 } : undefined); }
    catch { rec = new MediaRecorder(new MediaStream(tracks)); }
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = finish;
    screen?.getVideoTracks()[0]?.addEventListener('ended', () => stop());
    rec.start(1000);
    t0 = performance.now(); paused = 0; pausedAt = 0;
    bRec.innerHTML = IC.stop; bRec.classList.add('live');
    bPause.classList.remove('off');
    bar.classList.add('live');
  };
  const stop = () => { if (rec && rec.state !== 'inactive') rec.stop(); };
  const finish = () => {
    cancelAnimationFrame(raf);
    screen?.getTracks().forEach((t) => t.stop()); mic?.getTracks().forEach((t) => t.stop());
    actx?.close().catch(() => {}); actx = null;
    const mime = rec?.mimeType || type || 'video/webm', mp4 = mime.includes('mp4');
    const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
    const file = new File(chunks, `lesson-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${mp4 ? 'mp4' : 'webm'}`, { type: mp4 ? 'video/mp4' : 'video/webm' });
    rec = null;
    // the film is ready: one tap keeps it (sharing needs a fresh touch)
    bar.classList.remove('live'); bar.classList.add('done');
    const bShare = el('button', 'rb', IC.share);
    bar.replaceChildren(bClose, el('span', 'rtime', time.textContent || ''), bShare, bSave);
    // kept on the device (the Downloads folder, seen in the gallery), or sent with the share sheet
    bSave.onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = file.name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      bSave.classList.add('on');
      saved = true;
    };
    bShare.onclick = async () => {
      const nav = navigator as any;
      if (nav.canShare?.({ files: [file] })) { try { await nav.share({ files: [file] }); } catch { /* closed */ } }
      else await deliver(file);
    };
  };
  let saved = false;
  const bSave = el('button', 'rb save', IC.save);

  bRec.addEventListener('click', () => { if (!rec) start(); else stop(); });
  bPause.addEventListener('click', () => {
    if (!rec) return;
    if (rec.state === 'recording') { rec.pause(); pausedAt = performance.now(); bPause.innerHTML = IC.play; bar.classList.add('paused'); }
    else if (rec.state === 'paused') { rec.resume(); paused += performance.now() - pausedAt; pausedAt = 0; bPause.innerHTML = IC.pause; bar.classList.remove('paused'); }
  });
  const close = () => {
    // a film made but not yet kept: one more tap on ✕ lets it go
    if (bar.classList.contains('done') && !saved && !bClose.classList.contains('sure')) {
      bClose.classList.add('sure'); bSave.classList.add('nudge'); setTimeout(() => { bClose.classList.remove('sure'); bSave.classList.remove('nudge'); }, 2500);
      return;
    }
    if (rec) { rec.onstop = null; stop(); }
    cancelAnimationFrame(raf); clearInterval(timer);
    screen?.getTracks().forEach((t) => t.stop()); mic?.getTracks().forEach((t) => t.stop());
    setCam(false); setPen(false);
    removeEventListener('pointerdown', onTouch, true);
    bar.remove(); ink.remove(); camBox.remove();
    removeEventListener('resize', sizeInk);
    open = false;
  };
  bClose.addEventListener('click', close);
  addEventListener('resize', sizeInk);
}
