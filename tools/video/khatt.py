# The user's word «خط» (media2/khatt.png) written as a pen would: for every pixel, the moment it appears.
# Out: media2/khatt-t.png (R,G = 16-bit time 0..65000 along the strokes) and media2/khatt-path.json (the pen's way).
from PIL import Image
import numpy as np, json, sys
im = Image.open('media2/khatt.png').convert('RGBA'); A = np.array(im); W, H = im.size
S = [  # image px
    # خ: the head up, the top left to right, round the side, the bottom right to left
    [(604, 314), (650, 287), (740, 287), (785, 300), (800, 350), (785, 400), (740, 432), (540, 432)],
    # ط: the shell's back left to right, then its bottom right to left
    [(262, 384), (262, 330), (290, 290), (330, 287), (420, 287), (452, 300), (462, 340), (452, 384), (430, 432), (380, 432), (100, 432), (98, 452)],
    # ط: the stick, top to bottom
    [(258, 48), (258, 250)],
    # the dot of خ
    [(680, 160), (788, 112)],
]
pts = []; cum = 0; GAP = 60
for si, s in enumerate(S):
    if si: cum += GAP
    for a, b in zip(s, s[1:]):
        L = np.hypot(b[0] - a[0], b[1] - a[1]); n = max(2, int(L / 2))
        for i in range(n):
            t = i / n; pts.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, cum + L * t, si))
        cum += L
    pts.append((s[-1][0], s[-1][1], cum, si))
P = np.array(pts); total = cum
ys, xs = np.where(A[:, :, 3] > 0)
T = np.full((H, W), 65535, np.uint32)
for k in range(0, len(xs), 20000):
    x = xs[k:k + 20000, None]; y = ys[k:k + 20000, None]
    j = ((x - P[None, :, 0]) ** 2 + (y - P[None, :, 1]) ** 2).argmin(1)
    T[ys[k:k + 20000], xs[k:k + 20000]] = np.round(P[j, 2] / total * 65000).astype(np.uint32)
out = np.zeros((H, W, 4), np.uint8); out[:, :, 0] = T >> 8; out[:, :, 1] = T & 255; out[:, :, 3] = 255
Image.fromarray(out).save('media2/khatt-t.png')
# the pen's way, with a lift between strokes (the hand glides over the gap)
json.dump({'w': W, 'h': H, 'pts': [[round(p[0], 1), round(p[1], 1), round(p[2] / total, 5), int(p[3])] for p in pts[::3]]}, open('media2/khatt-path.json', 'w'))
if len(sys.argv) > 1:
    pv = Image.new('RGB', (W // 2 * 3, H // 2 * 2), 'white')
    for i, f in enumerate([0.15, 0.35, 0.55, 0.7, 0.85, 1.0]):
        B = A.copy(); B[~((T <= f * 65000) & (A[:, :, 3] > 0)), 3] = 0
        g = Image.new('RGBA', (W, H), 'white'); g.alpha_composite(Image.fromarray(B))
        pv.paste(g.convert('RGB').resize((W // 2, H // 2)), ((i % 3) * W // 2, (i // 3) * H // 2))
    pv.save(sys.argv[1])
print(round(total), len(pts))
