"""Android launcher icons and splash screens from assets/icon-source.png.

Run: python3 pwa/make-android-icons.py   (after pwa/make-icons.py; needs Pillow)
- Adaptive icon (Android 8+): one opaque 108dp layer. Launchers show the middle 72dp in their
  own shape (circle, squircle...), so the artwork is sized to fill that, on the same radial blue
  as the web app's maskable icon.
- Legacy icons (Android 6-7): the rounded artwork, and a round version.
- Splash: the icon centred on the brand blue.
"""
from PIL import Image, ImageDraw, ImageFilter
import math

RES = 'android/app/src/main/res/'
src = Image.open('assets/icon-source.png').convert('RGB')
W = src.size[0]
R = round(W * 0.196)
LIGHT, DARK = (24, 92, 245), (6, 30, 160)
BRAND = '#0B2FB5'

# Same corner fill as make-icons.py so the artwork can go full-bleed.
full = src.copy(); px, sp = full.load(), src.load()
for cx, cy in [(R, R), (W - 1 - R, R), (R, W - 1 - R), (W - 1 - R, W - 1 - R)]:
    for y in range(max(0, cy - R - 1), min(W, cy + R + 2)):
        for x in range(max(0, cx - R - 1), min(W, cx + R + 2)):
            dx, dy = x - cx, y - cy
            if (dx < 0) != (cx < W / 2) or (dy < 0) != (cy < W / 2):
                continue
            d = math.hypot(dx, dy)
            if d >= R - 6:
                k = (R - 6) / d
                px[x, y] = sp[round(cx + dx * k), round(cy + dy * k)]

def composed(S, art_frac):
    """Artwork feathered onto the radial blue, art_frac of the canvas wide."""
    bg = Image.new('RGB', (S, S)); d = ImageDraw.Draw(bg)
    for r in range(S, 0, -2):
        t = r / S
        d.ellipse([S / 2 - r, S * 0.42 - r, S / 2 + r, S * 0.42 + r], fill=tuple(round(a + (b - a) * t) for a, b in zip(LIGHT, DARK)))
    inner = round(S * art_frac)
    art = full.resize((inner, inner), Image.LANCZOS)
    f = max(2, inner // 40)
    fade = Image.new('L', (inner, inner), 0)
    ImageDraw.Draw(fade).rounded_rectangle([f, f, inner - f - 1, inner - f - 1], inner // 12, fill=255)
    bg.paste(art, ((S - inner) // 2,) * 2, fade.filter(ImageFilter.GaussianBlur(f * 0.7)))
    return bg

def mask(size, kind):
    s = 4; m = Image.new('L', (size * s, size * s), 0); d = ImageDraw.Draw(m)
    if kind == 'circle': d.ellipse([0, 0, size * s - 1, size * s - 1], fill=255)
    else: d.rounded_rectangle([0, 0, size * s - 1, size * s - 1], round(size * s * 0.2), fill=255)
    return m.resize((size, size), Image.LANCZOS)

# visible part of an adaptive icon is the middle 72 of 108dp
adaptive = composed(1296, 0.62)  # a little smaller than the 72dp window so round launchers keep the tagline
legacy = composed(1024, 0.92)
DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
for name, k in DENS.items():
    d = f'{RES}mipmap-{name}/'
    adaptive.resize((round(108 * k),) * 2, Image.LANCZOS).save(d + 'ic_launcher_foreground.png', optimize=True)
    n = round(48 * k)
    for file, kind in [('ic_launcher.png', 'rounded'), ('ic_launcher_round.png', 'circle')]:
        im = legacy.resize((n, n), Image.LANCZOS).convert('RGBA'); im.putalpha(mask(n, kind)); im.save(d + file, optimize=True)

# Splash screens (pre-Android 12; newer versions show the launcher icon on windowSplashScreenBackground)
icon = composed(1024, 0.92).convert('RGBA'); icon.putalpha(mask(1024, 'rounded'))
import glob
for path in glob.glob(RES + 'drawable*/splash.png'):
    w, h = Image.open(path).size
    out = Image.new('RGB', (w, h), BRAND)
    n = round(min(w, h) * 0.32)
    out.paste(icon.resize((n, n), Image.LANCZOS), ((w - n) // 2, (h - n) // 2), icon.resize((n, n), Image.LANCZOS))
    out.save(path, optimize=True)
print('android icons written')
