# v2: the phone higher, no mark over the video, two sounds centred under the phone.
# Builds the still layers of the YouTube Shorts layout (1080x1920): the app around, the phone frame, the sound's waves.
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter
S = sys.argv[1]  # work dir
W, H = 1080, 1920
# --- phone frame: cut (frame_cut.png from frame_cut.py), scale, then stretch the straight edges so the screen is 720x1280
fr = Image.open(f'{S}/frame_cut.png')  # 616x1205, screen at (59,49) 498x1107
k = 50 / 44
def premul(im):
    a = np.array(im).astype(float); a[..., :3] *= a[..., 3:4] / 255; return a
def unpremul(a):
    o = a.copy(); al = np.maximum(a[..., 3:4], 1e-3); o[..., :3] = np.where(a[..., 3:4] > 0, a[..., :3] * 255 / al, 0)
    return Image.fromarray(np.clip(o, 0, 255).astype(np.uint8), 'RGBA')
p = premul(fr)
chans = [Image.fromarray(p[..., c].astype(np.float32), 'F').resize((round(616 * k), round(1205 * k)), Image.LANCZOS) for c in range(4)]
p = np.clip(np.dstack([np.array(c) for c in chans]), 0, 255)
sx, sy = round(59 * k), round(49 * k)
scr_w, scr_h = round(498 * k), round(1107 * k)
cx, cy = p.shape[1] // 2, round(800 * k)
p = np.concatenate([p[:, :cx], np.repeat(p[:, cx:cx + 1], 720 - scr_w, 1), p[:, cx:]], 1)
p = np.concatenate([p[:cy], np.repeat(p[cy:cy + 1], 1280 - scr_h, 0), p[cy:]], 0)
frame = unpremul(p)
SY = 100
FX, FY = 180 - sx, SY - sy        # screen at (180,SY) 720x1280
print('frame', frame.size, 'at', FX, FY, 'screen', sx, sy)
# soft shadow under the phone, as on the app's work
a = frame.split()[3]
sh = Image.new('L', (W, H), 0); sh.paste(a, (FX, FY + 14)); sh = sh.filter(ImageFilter.GaussianBlur(22))
shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0)); shadow.putalpha(sh.point(lambda v: int(v * .22)))
top = Image.new('RGBA', (W, H), (0, 0, 0, 0)); top.alpha_composite(shadow); top.alpha_composite(frame, (FX, FY))
# the screen hole is transparent in top; shadow under the screen must not darken the video -> cut it out
hole = Image.new('L', (W, H), 0); ImageDraw.Draw(hole).rounded_rectangle((180 + 6, SY + 6, 900 - 6, SY + 1280 - 6), 40, fill=255)
ta = np.array(top); fa = np.zeros((H, W)); fa[FY:FY + frame.size[1], FX:FX + frame.size[0]] = np.array(a)
ta[..., 3] = np.where((np.array(hole) > 0) & (fa < 8), 0, ta[..., 3]); top = Image.fromarray(ta, 'RGBA')
# the video's play triangle, faint, in the screen's bottom-left (as the app draws a video's button)
def tri(d, x, y, s, col):
    d.polygon([(x + s * .1, y), (x + s, y + s / 2), (x + s * .1, y + s)], fill=col)
SS = 4
def triangle_layer(x, y, s, alpha, col=(40, 40, 44)):
    L = Image.new('RGBA', (W * 1, H), (0, 0, 0, 0))
    big = Image.new('RGBA', (int(s * 1.6) * SS, int(s * 1.6) * SS), (0, 0, 0, 0)); d = ImageDraw.Draw(big)
    o = s * .3
    pts = [((o + s * .1) * SS, o * SS), ((o + s) * SS, (o + s / 2) * SS), ((o + s * .1) * SS, (o + s) * SS)]
    d.polygon(pts, fill=col + (255,))
    d.line(pts + [pts[0], pts[1]], fill=col + (255,), width=int(s * .1 * SS), joint='curve')
    for (px, py) in pts:
        r = s * .05 * SS; d.ellipse((px - r, py - r, px + r, py + r), fill=col + (255,))
    sm = big.resize((big.size[0] // SS, big.size[1] // SS), Image.LANCZOS)
    al = sm.split()[3]
    shd = Image.new('RGBA', sm.size, (0, 0, 0, 0)); shd.putalpha(al.filter(ImageFilter.GaussianBlur(s * .08)).point(lambda v: int(v * .35)))
    t = Image.new('RGBA', sm.size, (0, 0, 0, 0)); t.alpha_composite(shd, (0, int(s * .03))); t.alpha_composite(sm)
    t.putalpha(t.split()[3].point(lambda v: int(v * alpha)))
    L.alpha_composite(t, (int(x - o), int(y - o))); return L
# --- the app around: its page and dock, a sound placed under the phone
app = Image.open(f'{S}/apphome.png').convert('RGBA')
A = .45
bw, bh = 180, 110
x0 = 540 - (0.2 + 4.72) * bw / 2       # centred under the phone: triangle to the end of the waves
geo = []
pl = Image.new('RGBA', (W, H), (0, 0, 0, 0))   # the two sounds: shown only once inserted
for k, (raw, y0) in enumerate([('mono203.raw', 1478)]):   # Studio's own music only
    pl.alpha_composite(triangle_layer(x0 + bw * .2, y0 + bh * .14, bh * .72, A))
    peaks = np.fromfile(f'{S}/{raw}', np.float32)
    n = 220; step = len(peaks) // n
    pk = np.array([np.abs(peaks[i * step:(i + 1) * step]).max() for i in range(n)]); pk /= pk.max()
    rx, ry, rw, rh = x0 + bw * 1.12, y0 + bh * .12, bw * 3.6, bh * .76
    def waves(alpha):
        big = Image.new('RGBA', (int(rw * SS) + 8, int(rh * SS) + 8), (0, 0, 0, 0)); d = ImageDraw.Draw(big)
        bwid = rw / n; mid = rh / 2
        for i, v in enumerate(pk):
            hh = max(rh * .04, v * rh); x = i * bwid + bwid * .2
            d.rectangle((x * SS, (mid - hh / 2) * SS, (x + max(.5, bwid * .6)) * SS, (mid + hh / 2) * SS), fill=(40, 40, 44, int(255 * alpha)))
        return big.resize((big.size[0] // SS, big.size[1] // SS), Image.LANCZOS)
    pl.alpha_composite(waves(A * .4), (int(rx), int(ry)))
    waves(A).save(f'{S}/p3played{k}.png')
    ph = Image.new('RGBA', (5, int(rh + bh * .12)), (40, 40, 44, int(255 * A))); ph.save(f'{S}/p3playhead{k}.png')
    geo.append(f'{int(rx)} {int(ry)} {rw:.1f} {int(ry - bh * .06)} 5')
app.convert('RGB').save(f'{S}/bg3.png')
pl.save(f'{S}/players3.png')
top.save(f'{S}/top3.png')
open(f'{S}/geo3.txt', 'w').write('\n'.join(geo) + '\n')
print(geo)
