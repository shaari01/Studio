"""Request 61: the user's new icons, never redrawn. The wide empty margins are cut back so buttons cannot overlap,
but a clear band is left all round (PAD of the picture's long side) so the glow is never clipped. Large enough to stay
sharp on a tablet."""
from PIL import Image, ImageFilter
A = 'art/icons-v3/'
UI = 'public-studio/ui/'
IC = 'public-studio/icons/'

PAD = 0.1

def fit(im, size, pad=PAD):
    """The picture cut to its drawing plus a clear band for the glow, centred in a transparent square of `size`."""
    x0, y0, x1, y1 = im.getchannel('A').getbbox()
    p = round(max(x1 - x0, y1 - y0) * pad)
    im = im.crop((x0 - p, y0 - p, x1 + p, y1 + p))
    k = size / max(im.size)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.alpha_composite(im, ((size - im.width) // 2, (size - im.height) // 2))
    return out

def ui(name, src, size):
    fit(Image.open(A + src).convert('RGBA'), size).save(UI + name + '.webp', lossless=True, method=6)

for name, src in (('broom', 'broom.png'), ('ready', 'ready.png'), ('grid', 'grid.png'), ('bgfill', 'bgfill.png'), ('scope', 'scope.png')):
    ui(name, src, 256)
ui('speaker-on', 'speaker-on.png', 512)
ui('speaker-off', 'speaker-off.png', 512)
# the glossy square takes the colour in hand: its mask is the body inside the rim
sq = Image.open(UI + 'bgfill.webp').convert('RGBA')
a = sq.getchannel('A').point(lambda v: 255 if v > 200 else 0)
a.filter(ImageFilter.MinFilter(13)).filter(ImageFilter.GaussianBlur(2.5)).convert('RGB').save(UI + 'bgfill-m.png')
# the app icon: transparent all round, at every size
app = Image.open(A + 'app-icon-v2.png').convert('RGBA')
for n, s in (('icon-512', 512), ('icon-192', 192), ('apple-touch-icon', 180), ('favicon-64', 64), ('favicon-32', 32)):
    fit(app, s, 0).save(IC + n + '.png', optimize=True)  # the app icon fills its square: no glow round it
fit(app, 64, 0).save('public-studio/favicon.ico', sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
