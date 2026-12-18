# The shield badge (Studio): the artist's silver shield, lit within (inner shield) or around (outer shield).
# usage: python3 mkshield.py art/icons-v3/shield.png public-studio/ui
import sys
from PIL import Image, ImageFilter, ImageChops
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGBA')
a = im.getchannel('A')
bb = a.point(lambda v: 255 if v >= 8 else 0).getbbox()
p = 6
bb = (max(0, bb[0]-p), max(0, bb[1]-p), min(im.width, bb[2]+p), min(im.height, bb[3]+p))
im = im.crop(bb)
H = 160
W = round(im.width * H / im.height)
im = im.resize((W, H), Image.LANCZOS)
d = out
A = im.getchannel('A')
# inner light: a strong white glow rising from the rim inward, plus a lit face
edge = ImageChops.invert(A).filter(ImageFilter.GaussianBlur(9))
glow = ImageChops.multiply(edge, A).point(lambda v: min(255, int(v * 3.4)))
w = Image.new('RGBA', im.size, (255, 255, 255, 0)); w.putalpha(glow)
inner = Image.alpha_composite(im, w)
veil = Image.new('RGBA', im.size, (255, 255, 255, 0)); veil.putalpha(A.point(lambda v: int(v * 0.42)))
inner = Image.alpha_composite(inner, veil)
inner.save(d + '/shield-in.webp', 'WEBP', lossless=True)
# outer light baked in: room around the shield for a white halo
pad = 26
W, H = im.width + 2 * pad, im.height + 2 * pad
big = Image.new('RGBA', (W, H), (0, 0, 0, 0)); big.paste(im, (pad, pad), im)
a2 = big.getchannel('A')
halo = a2.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(9)).point(lambda v: min(255, int(v * 2.2)))
hl = Image.new('RGBA', (W, H), (255, 255, 255, 0)); hl.putalpha(halo)
# a faint grey line just outside the light, so it also reads on a light row
ring = ImageChops.subtract(a2.filter(ImageFilter.MaxFilter(25)).filter(ImageFilter.GaussianBlur(4)), halo).point(lambda v: int(v * 0.35))
rg = Image.new('RGBA', (W, H), (90, 90, 96, 0)); rg.putalpha(ring)
out = Image.alpha_composite(Image.alpha_composite(rg, hl), big)
out.save(d + '/shield-out.webp', 'WEBP', lossless=True)
print(im.size, out.size)
