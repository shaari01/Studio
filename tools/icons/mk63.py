"""Request 63–65: the eraser and the sponge from the artist's tools catalogue (art/icons-v3/tools-catalog.png), long like the
other tools, for a screen on its side; upright the short ones stay, side by side. Cut from the sheet by their transparent margins only, never redrawn; 360 wide as the rest.
The sponge's green end is the paint: its mask carries the colour in hand (see tint.ts)."""
from PIL import Image
im = Image.open('art/icons-v3/tools-catalog.png').convert('RGBA')
for name, (y0, y1) in (('eraser', (3379, 3605)), ('sponge', (3715, 4035))):
    c = im.crop((0, y0, im.width, y1))
    c = c.crop(c.getchannel('A').getbbox())
    k = 358 / c.width
    c = c.resize((358, round(c.height * k)), Image.LANCZOS)
    out = Image.new('RGBA', (360, c.height + 2), (0, 0, 0, 0))
    out.alpha_composite(c, (1, 1))
    out.save('public-studio/ui/%s-long.webp' % name, lossless=True, method=6)
    if name == 'sponge':
        m = Image.new('L', out.size, 0)
        px, mp = out.load(), m.load()
        tot = n = 0.0
        for y in range(out.height):
            for x in range(out.width):
                r, g, b, a = px[x, y]
                if a < 8:
                    continue
                green = max(0.0, min(1.0, (g - max(r, b) - 6) / 30))
                v = green * a / 255
                mp[x, y] = int(255 * v)
                if v > 0.5:
                    tot += (0.299 * r + 0.587 * g + 0.114 * b) / 255; n += 1
        m.convert('RGB').save('public-studio/ui/sponge-long-m.png')
        print('sponge ref', round(tot / n, 3))
