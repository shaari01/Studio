# The user's word «خط» (media2/khatt.png) written as a pen would: for every pixel, the moment it appears.
# Out: media2/khatt-t.png (R,G = 16-bit time 0..65000 along the strokes) and media2/khatt-path.json (the pen's way).
from PIL import Image
import numpy as np, json, sys
im = Image.open('media2/khatt.png').convert('RGBA'); A = np.array(im); W, H = im.size
S = [  # image px
    # خ: the head up, the top left to right, round the side, the bottom right to left
    [(604, 314), (650, 287), (740, 287), (775, 297), (792, 350), (775, 410), (740, 432), (505, 432)],
    # ط: the shell's back left to right, then its bottom right to left
    [(262, 352), (262, 330), (285, 296), (330, 287), (440, 287), (480, 300), (492, 350), (480, 405), (450, 432), (380, 432), (110, 432), (98, 452)],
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
# the word is four separate pieces (the خ, its dot, the shell of ط, its stick): each pixel belongs to one piece only,
# and is shown only by the stroke that writes that piece, so no edge of another piece ever shows ahead of the pen
from scipy import ndimage
lab, nlab = ndimage.label(A[:, :, 3] > 40)
assert nlab == 4, nlab
_, (iy, ix) = ndimage.distance_transform_edt(lab == 0, return_indices=True)
piece = lab[iy, ix]  # the faint edge pixels join the piece they border
own = {si: piece[int(s[0][1]), int(s[0][0])] for si, s in enumerate(S)}  # each stroke starts on its own piece
assert sorted(own.values()) == [1, 2, 3, 4], own
R = 36
ys, xs = np.where(A[:, :, 3] > 0)
T = np.full((H, W), 65535, np.uint32)
for si in range(len(S)):
    Q = P[P[:, 3] == si]
    sel = piece[ys, xs] == own[si]
    sx, sy = xs[sel], ys[sel]
    for k in range(0, len(sx), 20000):
        x = sx[k:k + 20000, None]; y = sy[k:k + 20000, None]
        # like a broad nib: a pixel shows the first moment the pen comes within R of it (the strokes are 66 px thick)
        d2 = (x - Q[None, :, 0]) ** 2 + (y - Q[None, :, 1]) ** 2
        near = d2 <= R * R
        first = np.where(near.any(1), np.where(near, Q[None, :, 2], np.inf).min(1), Q[d2.argmin(1), 2] + R)  # the far rim follows a moment after
        T[sy[k:k + 20000], sx[k:k + 20000]] = np.round(np.minimum(first, total) / total * 65000).astype(np.uint32)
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
