"""Orders v8, ch. 6: the artist's tab pictures (art/icons-v3/tab-*.png), used as they are. Each tab's states share one
frame, so switching never moves the cup, the palette or the easel nor changes its size: the cup with its tools is
the empty cup with tools added (the empty cup sits at 12, 224 in it, its front 14 lower); the palette with its colour
is the empty palette with the blob on it. Prints the palette's mean lightness under its paint (TINT_REF)."""
from PIL import Image
import numpy as np
A = 'art/icons-v3/tab-'; UI = 'public-studio/ui/'
def put(src, size, at):
    f = Image.new('RGBA', size, (0, 0, 0, 0)); f.alpha_composite(Image.open(A + src + '.png').convert('RGBA'), at); return f
def save(im, name):
    if name.endswith('.png'): im.save(UI + name, optimize=True)
    else: im.save(UI + name, lossless=True, method=6)
CUP = (341, 584)
save(put('cup-tools', CUP, (0, 0)), 'cup.webp')
save(put('cup-empty', CUP, (12, 224)), 'cup-empty.webp')
save(put('cup-empty', CUP, (12, 224)), 'cup-back.png')
save(put('cup-front', CUP, (12, 238)), 'cup-front.png')
PAL = (597, 506)
col = put('palette-colour', PAL, (0, 0)); save(col, 'palette.webp')
save(put('palette-3', PAL, (1, 2)), 'palette3.webp')
save(put('palette-empty', PAL, (0, 0)), 'palette-empty.webp')
d = np.array(col).astype(float) / 255; r, g, b, al = d[..., 0], d[..., 1], d[..., 2], d[..., 3]
m = np.clip((g - np.maximum(r, b) - 0.05) / 0.15, 0, 1) * al
Image.fromarray((m * 255).astype(np.uint8)).convert('RGB').save(UI + 'palette-m.png')
L = 0.299 * r + 0.587 * g + 0.114 * b
print('palette ref %.3f' % float((L * m).sum() / m.sum()))
save(put('easel-empty', (457, 621), (0, 0)), 'easel.webp')
save(put('easel-painted', (457, 621), (0, 0)), 'easel3.webp')
