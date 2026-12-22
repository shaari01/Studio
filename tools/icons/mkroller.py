"""Orders v8, ch. 4: the roller, the artist's picture as given. Only its empty margin is cut; the green nap is its
mask, so it takes the colour in hand like the paint on the other tools. Prints the mean lightness of the nap
(TINT_REF in tint.ts)."""
from PIL import Image
import numpy as np
im = Image.open('art/icons-v3/roller.png').convert('RGBA')
a = np.array(im)
x0, y0, x1, y1 = Image.fromarray(a[:, :, 3]).point(lambda v: 255 if v > 8 else 0).getbbox()
im = im.crop((x0 - 1, y0 - 1, x1 + 1, y1 + 1))
k = 360 / im.width
im = im.resize((360, round(im.height * k)), Image.LANCZOS)
im.save('public-studio/ui/roller.webp', lossless=True, method=6)
d = np.array(im).astype(float)
r, g, b, al = d[..., 0], d[..., 1], d[..., 2], d[..., 3] / 255
# green, and how green: the nap; the silver ends stay as painted
m = np.clip((g - np.maximum(r, b) - 12) / 40, 0, 1) * al
Image.fromarray((m * 255).astype(np.uint8)).convert('RGB').save('public-studio/ui/roller-m.png')
L = (0.299 * r + 0.587 * g + 0.114 * b) / 255
print('size', im.size, 'ref', round(float((L * m).sum() / m.sum()), 3), 'aspect', round(im.width / im.height, 3))
