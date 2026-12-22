"""The artist's updated tools column (after orders v8): every tool cut from art/icons-v3/tools-column-v8.webp as it is,
only the empty margin trimmed. The parts that carry paint become the mask that takes the colour in hand (green, the
pen's blue nib, the pencil's lead and black body), and the script prints for each tool the mean lightness of those
parts (TINT_REF in tint.ts) and its measures by its ends (GEOM in ui.ts)."""
from PIL import Image
import numpy as np, colorsys
SRC = 'art/icons-v3/tools-column-v8.webp'
UI = 'public-studio/ui/'
ROWS = ['pen', 'brush', 'marker', 'pastel', 'paint', 'knife', 'airbrush', 'roller', 'charcoal', 'smudge', 'ruler', 'cutter', None]
im = Image.open(SRC).convert('RGBA'); A = np.array(im)[:, :, 3]
# the rows of the column, by the empty bands between them
rows, s = [], None
for y, v in enumerate((A > 10).any(1)):
    if v and s is None: s = y
    if not v and s is not None: rows.append((s, y)); s = None
if s is not None: rows.append((s, A.shape[0]))
assert len(rows) == 13, rows
def trim(piece):
    a = np.array(piece)[:, :, 3]
    ys, xs = np.where(a > 8)
    return piece.crop((max(0, xs.min() - 1), max(0, ys.min() - 1), min(piece.width, xs.max() + 2), min(piece.height, ys.max() + 2)))
pieces = {}
for name, (y0, y1) in zip(ROWS, rows):
    band = im.crop((0, y0, im.width, y1))
    if name: pieces[name] = trim(band); continue
    # the last row: the sponge (left) and the eraser (right), split at the widest gap
    cols = (np.array(band)[:, :, 3] > 10).any(0)
    xs = np.where(cols)[0]; gaps = np.where(np.diff(xs) > 1)[0]
    cut = xs[gaps[np.argmax(np.diff(xs)[gaps])]] + 1
    pieces['sponge'] = trim(band.crop((0, 0, cut, band.height)))
    pieces['eraser'] = trim(band.crop((cut, 0, band.width, band.height)))
TINT = {'pen', 'brush', 'marker', 'pastel', 'paint', 'knife', 'airbrush', 'roller', 'sponge'}
for name, p in pieces.items():
    if name not in ('sponge', 'eraser') and p.width != 360:
        p = p.resize((360, round(p.height * 360 / p.width)), Image.LANCZOS)
    p.save(UI + name + '.webp', lossless=True, method=6)
    d = np.array(p).astype(float); r, g, b, al = d[..., 0] / 255, d[..., 1] / 255, d[..., 2] / 255, d[..., 3] / 255
    mx, mn = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b)
    L = 0.299 * r + 0.587 * g + 0.114 * b
    out = ''
    if name in TINT:
        if name == 'pen':   # the blue nib
            m = np.clip((b - np.maximum(r, g) - 0.08) / 0.15, 0, 1)
        elif name == 'brush':   # the lead and the black body
            m = np.clip((0.32 - mx) / 0.1, 0, 1) * np.clip((0.12 - (mx - mn)) / 0.06, 0, 1)
        else:   # green
            m = np.clip((g - np.maximum(r, b) - 0.05) / 0.15, 0, 1)
        m = m * al
        Image.fromarray((m * 255).astype(np.uint8)).convert('RGB').save(UI + name + '-m.png')
        out = 'ref %.3f' % float((L * m).sum() / max(1e-6, m.sum()))
    # measured by its ends: the height of the tip and the back, and their middle
    a = d[..., 3] > 40; W = a.shape[1]; e = max(3, round(W * 0.06))
    ys = np.where(a[:, :e].any(1) | a[:, -e:].any(1))[0]
    print('%-9s %4dx%-4d asp %.3f ends %.4f mid %.3f %s' % (name, p.width, p.height, p.width / p.height, (ys.max() - ys.min() + 1) / W, (ys.min() + ys.max() + 1) / 2 / p.height, out))
