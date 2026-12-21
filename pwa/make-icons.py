"""Build all app icons from assets/icon-source.png (rounded-corner artwork on black).

Run: python3 pwa/make-icons.py
- any icons keep the artwork's own rounded corners, with transparent outside
- full-bleed icons (iOS, Android maskable) fill the black corners by extending the edge color
"""
import math
from PIL import Image, ImageDraw

SRC = 'assets/icon-source.png'
OUT = 'public/icons/'
src = Image.open(SRC).convert('RGB')
W, H = src.size
R = round(W * 0.196)  # corner radius of the artwork (~246px at 1254)

def rounded_mask(size, radius, scale=4):
    big = Image.new('L', (size * scale, size * scale), 0)
    ImageDraw.Draw(big).rounded_rectangle([0, 0, size * scale - 1, size * scale - 1], radius * scale, fill=255)
    return big.resize((size, size), Image.LANCZOS)

# Full-bleed: each pixel outside the rounded rect takes the color found just inside the arc.
full = src.copy()
px, sp = full.load(), src.load()
inset = 6  # step past the anti-aliased edge
for cx, cy in [(R, R), (W - 1 - R, R), (R, H - 1 - R), (W - 1 - R, H - 1 - R)]:
    for y in range(max(0, cy - R - 1), min(H, cy + R + 2)):
        for x in range(max(0, cx - R - 1), min(W, cx + R + 2)):
            dx, dy = x - cx, y - cy
            # only the outer quadrant of each corner
            if (dx < 0) != (cx < W / 2) or (dy < 0) != (cy < H / 2):
                continue
            d = math.hypot(dx, dy)
            if d >= R - inset:
                k = (R - inset) / d if d else 0
                sx, sy = round(cx + dx * k), round(cy + dy * k)
                px[x, y] = sp[sx, sy]

def save(img, size, name):
    img.resize((size, size), Image.LANCZOS).save(OUT + name, optimize=True)

rgba = src.convert('RGBA')
rgba.putalpha(rounded_mask(W, R - 2))
# Tab-sized favicons use the simplified wallet mark instead: node pwa/render-small-icons.cjs
for size, name in [(192, 'icon-192.png'), (512, 'icon-512.png')]:
    save(rgba, size, name)

save(full, 180, 'apple-touch-icon.png')

# Maskable: launchers may crop to a circle of 80% diameter, so shrink the artwork onto a
# radial blue that matches its edges, feathering the artwork's border so no frame shows.
from PIL import ImageFilter
S = 1024
bg = Image.new('RGB', (S, S))
d = ImageDraw.Draw(bg)
light, dark = (24, 92, 245), (6, 30, 160)
for r in range(S, 0, -2):
    t = r / S
    d.ellipse([S / 2 - r, S * 0.42 - r, S / 2 + r, S * 0.42 + r], fill=tuple(round(a + (b - a) * t) for a, b in zip(light, dark)))
inner = round(S * 0.86)
art = full.resize((inner, inner), Image.LANCZOS)
fade = Image.new('L', (inner, inner), 0)
ImageDraw.Draw(fade).rounded_rectangle([26, 26, inner - 27, inner - 27], 70, fill=255)
bg.paste(art, ((S - inner) // 2,) * 2, fade.filter(ImageFilter.GaussianBlur(18)))
save(bg, 512, 'maskable-512.png')
print('icons written')
