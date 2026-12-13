#!/usr/bin/env python3
"""Draws the original artwork and theme.json files of the demo skins in skins/src/.

Everything here is generated from code (gradients, curves, noise), so the demo skins contain no
third-party images. Only needed to re-create the demo skins; normal skin authors make their
images in any editor and skip this script.

    python3 scripts/skin-art/make_demo_skins.py [--out skins/src] [--pro-out /tmp/pro]

Needs Python 3 with Pillow and numpy.
"""
import argparse
import json
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H = 1920, 1080
rng = np.random.default_rng(2026)


# ------------------------------------------------------------------------------------- helpers
def hexrgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)


def vgrad(stops, w=W, h=H):
    """Vertical gradient from [(pos, '#hex'), ...]"""
    y = np.linspace(0, 1, h, dtype=np.float32)
    out = np.zeros((h, 3), np.float32)
    for c in range(3):
        out[:, c] = np.interp(y, [p for p, _ in stops], [hexrgb(col)[c] for _, col in stops])
    return np.repeat(out[:, None, :], w, axis=1)


def grid(w=W, h=H):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    return xx / w, yy / h


def add_glow(img, cx, cy, r, color, strength=1.0):
    x, y = grid(img.shape[1], img.shape[0])
    d = np.sqrt(((x - cx) * img.shape[1] / img.shape[0]) ** 2 + (y - cy) ** 2)
    a = np.exp(-(d / r) ** 2) * strength
    return img + a[..., None] * hexrgb(color)[None, None, :]


def vignette(img, amount=0.45):
    x, y = grid(img.shape[1], img.shape[0])
    d = np.sqrt((x - 0.5) ** 2 * 1.4 + (y - 0.5) ** 2)
    return img * (1 - amount * np.clip(d * 1.4, 0, 1) ** 2)[..., None]


def noise(img, amount=4.0):
    return img + rng.normal(0, amount, img.shape[:2])[..., None]


def to_image(arr):
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGB')


# These four were redrawn for TT Desk 1.5 by wallpapers2.py, symbols2.py and themes2.py; this script
# leaves their folders alone so it cannot bring back the old versions.
REPLACED = ('tt.glacier-tiles', 'tt.breeze-dock', 'tt.neon-arena', 'tt.paper-calm')


def replaced(path):
    return any(f'{os.sep}{r}{os.sep}' in path + os.sep for r in REPLACED)


def save_jpg(img, path, q=86):
    if replaced(path):
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, 'JPEG', quality=q, optimize=True, progressive=True)


def blend_layer(base, mask, color, alpha=1.0):
    m = (mask * alpha)[..., None]
    return base * (1 - m) + hexrgb(color)[None, None, :] * m if isinstance(color, str) else base * (1 - m) + color * m


# ------------------------------------------------------------------------------------- wallpapers
def aurora(variant='night'):
    if variant == 'night':
        img = vgrad([(0, '#020611'), (0.55, '#06142b'), (1, '#0b2a3d')])
        ribbons = [('#16e0b4', 0.36, 0.09, 1.0), ('#2a9dff', 0.30, 0.07, 0.8), ('#8b5cff', 0.44, 0.06, 0.7)]
    else:
        img = vgrad([(0, '#0c1030'), (0.6, '#2a2457'), (1, '#e7906b')])
        ribbons = [('#ff8fb1', 0.34, 0.08, 0.7), ('#7f8cff', 0.28, 0.06, 0.8), ('#36e0c0', 0.42, 0.05, 0.6)]
    x, y = grid()
    for i, (col, base, width, s) in enumerate(ribbons):
        center = base + 0.07 * np.sin(x * (5.2 + i) + i * 1.7) + 0.035 * np.sin(x * 13.0 + i)
        band = np.exp(-((y - center) / width) ** 2)
        curtain = 0.62 + 0.38 * (0.5 + 0.5 * np.sin(x * 23 + 2.5 * np.sin(x * 6 + i) + i)) * (0.6 + 0.4 * np.sin(x * 7.3 + i * 2.2))
        fade = np.clip(1 - (y - center) * 2.2, 0, 1)
        img = img + (band * curtain * fade * s)[..., None] * hexrgb(col)[None, None, :] * 0.85
    stars = rng.random((H, W)) > 0.9986
    sky = (y < 0.75)
    img[stars & sky] = img[stars & sky] * 0.3 + 230
    return to_image(noise(vignette(img, 0.35), 2.0)).filter(ImageFilter.GaussianBlur(1.2))


def glacier():
    img = vgrad([(0, '#071a3f'), (0.6, '#0f3f8f'), (1, '#1d74d8')])
    img = add_glow(img, 0.62, 0.55, 0.45, '#5cc8ff', 0.55)
    base = to_image(img).convert('RGBA')
    layer = Image.new('RGBA', (W * 2, H * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    r = np.random.default_rng(11)
    for i in range(26):
        cx, cy = r.uniform(0.35, 1.0) * W * 2, r.uniform(0.15, 1.0) * H * 2
        size = r.uniform(180, 620)
        ang = r.uniform(0, math.pi)
        pts = []
        for k in range(r.integers(3, 6)):
            a = ang + k * (2 * math.pi / 5) + r.uniform(-0.3, 0.3)
            rr = size * r.uniform(0.5, 1.0)
            pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr * 0.7))
        tint = [(170, 225, 255), (120, 190, 255), (210, 240, 255), (90, 160, 240)][i % 4]
        d.polygon(pts, fill=tint + (int(r.uniform(14, 46)),), outline=(230, 248, 255, 60), width=3)
    layer = layer.resize((W, H), Image.LANCZOS)
    out = Image.alpha_composite(base, layer).convert('RGB')
    return out.filter(ImageFilter.GaussianBlur(0.8))


def dunes(palette='sunset'):
    pal = {
        'sunset': (['#ffd9a6', '#f9a8a1', '#b88bd6'], ['#f2a16b', '#d9787f', '#9a5fa8', '#5f3c7d', '#3a2652']),
        'dawn': (['#fde7c8', '#f6c3b0', '#c9b6e4'], ['#f1c48f', '#e7a3a0', '#b48bc2', '#80699f', '#4f4673']),
        'noon': (['#bfe3ff', '#e6f3ff', '#fff3d9'], ['#f2d49a', '#e8bf7c', '#d8a35f', '#b9824a', '#8a5d36']),
        'dusk': (['#2b2a5c', '#7a4f8f', '#f08a6a'], ['#6b4a86', '#4f3a73', '#3a2b5c', '#271f45', '#171331']),
        'night': (['#05081a', '#0d1740', '#26306b'], ['#1d2552', '#171e44', '#111735', '#0b1027', '#070a1a']),
        'mist': (['#e7ecef', '#d5dde3', '#c3ccd5'], ['#b9c3cc', '#a5b0bb', '#8f9ba8', '#7b8794', '#66717d']),
    }[palette]
    sky, layers = pal
    img = vgrad([(0, sky[0]), (0.45, sky[1]), (0.75, sky[2]), (1, sky[2])])
    x, y = grid()
    sun_y = 0.5 if palette in ('sunset', 'dawn', 'dusk') else 0.3
    if palette == 'night':
        img = add_glow(img, 0.72, 0.28, 0.035, '#fff6d8', 4.0)
        img = add_glow(img, 0.72, 0.28, 0.16, '#6d7dd6', 0.35)
        stars = (rng.random((H, W)) > 0.9988) & (y < 0.6)
        img[stars] = 225
    elif palette != 'mist':
        img = add_glow(img, 0.3, sun_y, 0.05, '#fff1cf', 3.0)
        img = add_glow(img, 0.3, sun_y, 0.22, '#ffd2a0', 0.4)
    for i, col in enumerate(layers):
        base = 0.52 + i * 0.1
        top = base + 0.045 * np.sin(x * (3.0 + i * 0.7) + i * 2.1) + 0.02 * np.sin(x * (9 + i) + i)
        mask = np.clip((y - top) * H / 2.5, 0, 1)
        shade = 1.0 + 0.18 * np.clip((y - top) * 3.5, 0, 1)
        layer = hexrgb(col)[None, None, :] / shade[..., None]
        img = img * (1 - mask[..., None]) + layer * mask[..., None]
        if palette == 'mist':
            img = img * 0.82 + vgrad([(0, '#eef2f4'), (1, '#dfe5ea')]) * 0.18 * (1 - mask[..., None] * 0.5)
    return to_image(noise(img, 2.0)).filter(ImageFilter.GaussianBlur(0.5))


def synthwave():
    img = vgrad([(0, '#07020f'), (0.42, '#2a0838'), (0.6, '#5a0d55'), (0.62, '#13041f'), (1, '#05010a')])
    x, y = grid()
    # striped sun
    cx, cy, r = 0.5, 0.46, 0.2
    d = np.sqrt(((x - cx) * W / H) ** 2 + (y - cy) ** 2)
    sun = (d < r) & (y < 0.6)
    stripes = ~(((y - 0.38) > 0) & (np.mod((y - 0.38) * H, 26) < 2 + (y - 0.38) * 60))
    t = np.clip((y - (cy - r)) / (2 * r), 0, 1)
    sun_col = (1 - t)[..., None] * hexrgb('#ffd166')[None, None, :] + t[..., None] * hexrgb('#ff2e88')[None, None, :]
    m = (sun & stripes)[..., None]
    img = np.where(m, sun_col, img)
    img = add_glow(img, cx, cy, 0.32, '#ff2e88', 0.35)
    # perspective grid on the floor
    floor = y > 0.62
    depth = np.where(floor, (y - 0.6) / 0.4, 0)
    persp = np.where(floor, (x - 0.5) / np.maximum(depth, 0.02), 0)
    vlines = np.abs(np.mod(persp * 6 + 0.5, 1) - 0.5) < 0.04 / np.maximum(depth, 0.08) * 0.35
    zpos = np.where(floor, 1 / np.maximum(depth, 0.02), 0)
    hlines = np.abs(np.mod(zpos * 1.6, 1) - 0.5) > 0.47
    lines = floor & (vlines | hlines)
    glow = lines.astype(np.float32)
    glow_img = Image.fromarray((glow * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3))
    g = np.asarray(glow_img, np.float32) / 255
    img = img + (g * 0.9)[..., None] * hexrgb('#b026ff')[None, None, :] + (glow * 0.8)[..., None] * hexrgb('#ff6ad5')[None, None, :]
    img = add_glow(img, 0.5, 0.62, 0.12, '#ff2e88', 0.25)
    stars = (rng.random((H, W)) > 0.9991) & (y < 0.5)
    img[stars] = 220
    return to_image(vignette(img, 0.4))


def paper():
    img = vgrad([(0, '#f3eee6'), (1, '#e8e0d4')])
    base = to_image(noise(img, 3.0)).convert('RGBA')
    layer = Image.new('RGBA', (W * 2, H * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    shapes = [
        ((1.25, 0.95), 0.55, (143, 179, 154, 120)),
        ((1.52, 0.30), 0.34, (214, 167, 128, 105)),
        ((0.22, 1.12), 0.42, (196, 107, 79, 70)),
        ((0.92, 0.12), 0.13, (63, 125, 92, 90)),
    ]
    for (cx, cy), r, col in shapes:
        cx, cy, rr = cx * W, cy * H, r * H * 2
        d.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), fill=col)
    for i in range(5):
        rr = (0.3 + i * 0.07) * H * 2
        d.arc((W * 1.35 - rr, H * 1.1 - rr, W * 1.35 + rr, H * 1.1 + rr), 180, 300, fill=(60, 56, 50, 60), width=4)
    layer = layer.resize((W, H), Image.LANCZOS)
    return Image.alpha_composite(base, layer).convert('RGB')


def midnight():
    img = vgrad([(0, '#020205'), (0.7, '#070b1a'), (1, '#0d1530')])
    img = add_glow(img, 0.7, 0.35, 0.4, '#1b2a6b', 0.5)
    base = to_image(img).convert('RGBA')
    layer = Image.new('RGBA', (W * 2, H * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    r = np.random.default_rng(7)
    pts = [(r.uniform(0.05, 0.95) * W * 2, r.uniform(0.05, 0.9) * H * 2) for _ in range(46)]
    for i, p in enumerate(pts):
        near = sorted(pts, key=lambda q: (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2)[1:3]
        for q in near:
            d.line([p, q], fill=(224, 176, 79, 70), width=3)
    for p in pts:
        rr = r.uniform(4, 10)
        d.ellipse((p[0] - rr, p[1] - rr, p[0] + rr, p[1] + rr), fill=(255, 222, 150, 220))
    layer = layer.resize((W, H), Image.LANCZOS).filter(ImageFilter.GaussianBlur(0.6))
    return Image.alpha_composite(base, layer).convert('RGB')


# ------------------------------------------------------------------------------------- icons
def icon_tile(path, c1, c2, glyph, size=256, radius=0.24):
    if replaced(path):
        return
    s = size * 4
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    grad = np.zeros((s, s, 3), np.float32)
    x, y = np.mgrid[0:s, 0:s].astype(np.float32) / s
    t = np.clip((x + y) / 2, 0, 1)[..., None]
    grad = (1 - t) * hexrgb(c1)[None, None, :] + t * hexrgb(c2)[None, None, :]
    bg = Image.fromarray(grad.astype(np.uint8), 'RGB').convert('RGBA')
    mask = Image.new('L', (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, s - 1, s - 1), radius=int(s * radius), fill=255)
    img.paste(bg, (0, 0), mask)
    d = ImageDraw.Draw(img)
    c = s / 2
    white = (255, 255, 255, 255)
    lw = int(s * 0.055)
    if glyph == 'sparkle':
        for ang, ln in [(0, 0.3), (90, 0.3), (45, 0.14), (135, 0.14)]:
            a = math.radians(ang)
            pts = []
            for sgn in (1, -1):
                pts += [(c + math.cos(a) * ln * s * sgn, c + math.sin(a) * ln * s * sgn)]
            perp = (math.cos(a + math.pi / 2) * s * 0.045, math.sin(a + math.pi / 2) * s * 0.045)
            d.polygon([pts[0], (c + perp[0], c + perp[1]), pts[1], (c - perp[0], c - perp[1])], fill=white)
    elif glyph == 'crystal':
        pts = [(c, s * 0.18), (s * 0.78, s * 0.42), (c, s * 0.82), (s * 0.22, s * 0.42)]
        d.polygon(pts, outline=white, width=lw)
        d.line([(s * 0.22, s * 0.42), (s * 0.78, s * 0.42)], fill=white, width=lw)
        d.line([(c, s * 0.18), (c, s * 0.82)], fill=white, width=lw)
    elif glyph == 'sun':
        r = s * 0.17
        d.ellipse((c - r, c - r - s * 0.05, c + r, c + r - s * 0.05), fill=white)
        for i in range(3):
            yy = s * (0.66 + i * 0.075)
            d.arc((s * 0.2, yy - s * 0.06, s * 0.5, yy + s * 0.06), 200, 340, fill=white, width=int(lw * 0.8))
            d.arc((s * 0.5, yy - s * 0.06, s * 0.8, yy + s * 0.06), 20, 160, fill=white, width=int(lw * 0.8))
    elif glyph == 'play':
        d.polygon([(s * 0.36, s * 0.26), (s * 0.76, c), (s * 0.36, s * 0.74)], outline=white, width=lw)
        d.line([(s * 0.2, s * 0.8), (s * 0.8, s * 0.8)], fill=white, width=int(lw * 0.7))
    elif glyph == 'leaf':
        # a leaf: two arcs meeting at the tips, a midrib and a short stem
        pts_a, pts_b = [], []
        for k in range(41):
            t = k / 40
            px, py = s * (0.28 + 0.46 * t), s * (0.74 - 0.48 * t)
            bulge = math.sin(t * math.pi) * s * 0.16
            pts_a.append((px - bulge * 0.7, py - bulge * 0.7))
            pts_b.append((px + bulge * 0.7, py + bulge * 0.7))
        d.polygon(pts_a + pts_b[::-1], fill=white)
        d.line([(s * 0.3, s * 0.72), (s * 0.7, s * 0.29)], fill=(63, 125, 92, 255), width=int(lw * 0.6))
        d.line([(s * 0.22, s * 0.8), (s * 0.31, s * 0.71)], fill=white, width=lw)
    elif glyph == 'gear':
        r1 = s * 0.25
        teeth = Image.new('L', (s, s), 0)
        td = ImageDraw.Draw(teeth)
        for i in range(8):
            a = i * math.pi / 4
            pts = []
            for dx, dy in [(-0.05, -0.33), (0.05, -0.33), (0.07, -0.2), (-0.07, -0.2)]:
                xx, yy = dx * s, dy * s
                pts.append((c + xx * math.cos(a) - yy * math.sin(a), c + xx * math.sin(a) + yy * math.cos(a)))
            td.polygon(pts, fill=255)
        td.ellipse((c - r1, c - r1, c + r1, c + r1), fill=255)
        td.ellipse((c - s * 0.1, c - s * 0.1, c + s * 0.1, c + s * 0.1), fill=0)
        img.paste(Image.new('RGBA', (s, s), white), (0, 0), teeth)
    elif glyph == 'phone':
        d.rounded_rectangle((s * 0.33, s * 0.18, s * 0.67, s * 0.82), radius=int(s * 0.07), outline=white, width=lw)
        d.line([(s * 0.45, s * 0.73), (s * 0.55, s * 0.73)], fill=white, width=lw)
    img = img.resize((size, size), Image.LANCZOS)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, 'PNG', optimize=True)


# ------------------------------------------------------------------------------------- skins
APP_MIN = '1.4.0'


def write_theme(folder, theme):
    if replaced(folder):
        print('kept (made by themes2.py):', os.path.basename(folder))
        return
    for d in ('assets', 'wallpapers', 'icons', 'preview'):
        os.makedirs(os.path.join(folder, d), exist_ok=True)
        keep = os.path.join(folder, d, '.gitkeep')
        if not os.listdir(os.path.join(folder, d)):
            open(keep, 'w').close()
    with open(os.path.join(folder, 'theme.json'), 'w', encoding='utf-8') as f:
        json.dump(theme, f, ensure_ascii=False, indent=2)
        f.write('\n')
    with open(os.path.join(folder, 'LICENSE.txt'), 'w', encoding='utf-8') as f:
        f.write('Artwork generated by scripts/skin-art/make_demo_skins.py for TT Desk.\n'
                'Released under CC0 1.0 (public domain): https://creativecommons.org/publicdomain/zero/1.0/\n')


def base_theme(id_, name, desc, appearance=None, **kw):
    t = {
        'schemaVersion': 1,
        'id': id_,
        'type': kw.pop('type', 'skin'),
        'name': name,
        'version': kw.pop('version', '1.0.0'),
        'author': 'Top Tutorials',
        'description': desc,
        'license': 'CC0-1.0',
        'minAppVersion': APP_MIN,
    }
    if appearance is not None:
        t['appearance'] = appearance
    t.update(kw)
    t['preview'] = 'preview/preview.jpg'
    return t


def build(out, pro_out):
    # Aurora Glass ------------------------------------------------------------------
    f = os.path.join(out, 'tt.aurora-glass')
    save_jpg(aurora('night'), os.path.join(f, 'wallpapers/aurora-night.jpg'))
    save_jpg(aurora('dawn'), os.path.join(f, 'wallpapers/aurora-dawn.jpg'))
    icon_tile(os.path.join(f, 'icons/start.png'), '#16e0b4', '#7b5cff', 'sparkle')
    icon_tile(os.path.join(f, 'icons/settings.png'), '#1b2a4a', '#2c4f7a', 'gear')
    icon_tile(os.path.join(f, 'icons/phone.png'), '#0fb9b1', '#2a7fff', 'phone')
    write_theme(f, base_theme(
        'tt.aurora-glass',
        {'en': 'Aurora Glass', 'ar': 'زجاج الشفق'},
        {'en': 'Frosted glass panels floating over a northern-lights sky.', 'ar': 'لوحات زجاجية فوق سماء الشفق القطبي.'},
        {
            'colors': {
                'accent': '#2bd4bd', 'accent2': '#7b6cff', 'glassDark': 'rgba(10, 18, 34, 0.55)', 'glassDarkBorder': 'rgba(120, 220, 255, 0.18)',
                'taskbar': 'rgba(8, 14, 28, 0.5)', 'taskbarPanel': 'rgba(255, 255, 255, 0.06)', 'windowBar': 'rgba(12, 20, 38, 0.96)',
                'windowBarText': '#d8f6ff', 'clockAccent': '#2bd4bd',
            },
            'radius': {'window': 16}, 'blur': 30, 'font': 'system',
            'taskbar': {'style': 'floating', 'layout': 'center', 'height': 66},
            'icons': {'shape': 'squircle', 'start': 'icons/start.png', 'apps': {'com.android.settings': 'icons/settings.png', '__mirror__': 'icons/phone.png'}},
        },
        wallpaper={'file': 'wallpapers/aurora-night.jpg', 'dark': True},
        wallpapers=[
            {'file': 'wallpapers/aurora-night.jpg', 'dark': True, 'name': {'en': 'Night', 'ar': 'ليل'}},
            {'file': 'wallpapers/aurora-dawn.jpg', 'dark': True, 'name': {'en': 'Dawn', 'ar': 'فجر'}},
        ],
    ))

    # Glacier Tiles (Windows-style) -----------------------------------------------------
    f = os.path.join(out, 'tt.glacier-tiles')
    save_jpg(glacier(), os.path.join(f, 'wallpapers/glacier.jpg'))
    icon_tile(os.path.join(f, 'icons/start.png'), '#2f7cf6', '#5cc8ff', 'crystal', radius=0.12)
    write_theme(f, base_theme(
        'tt.glacier-tiles',
        {'en': 'Glacier Tiles', 'ar': 'بلاطات الجليد'},
        {'en': 'A solid taskbar on the left and crisp corners: feels right at home on a PC.', 'ar': 'شريط مهام ثابت على اليسار وزوايا حادة: إحساس الكمبيوتر المألوف.'},
        {
            'colors': {
                'accent': '#2f7cf6', 'accent2': '#5cc8ff', 'taskbar': 'rgba(12, 22, 40, 0.86)', 'windowBar': 'rgba(22, 34, 56, 0.98)',
                'windowBarText': '#e8f0ff', 'clockAccent': '#5cc8ff',
            },
            'radius': {'window': 6}, 'blur': 18, 'font': 'system',
            'taskbar': {'style': 'solid', 'layout': 'start', 'height': 56},
            'icons': {'shape': 'rounded', 'start': 'icons/start.png'},
        },
        wallpaper={'file': 'wallpapers/glacier.jpg', 'dark': True},
    ))

    # Breeze Dock (macOS-style) -----------------------------------------------------------
    f = os.path.join(out, 'tt.breeze-dock')
    save_jpg(dunes('sunset'), os.path.join(f, 'wallpapers/dunes.jpg'))
    icon_tile(os.path.join(f, 'icons/start.png'), '#ff9a62', '#f2648f', 'sun')
    write_theme(f, base_theme(
        'tt.breeze-dock',
        {'en': 'Breeze Dock', 'ar': 'نسيم الرصيف'},
        {'en': 'A floating, centered dock, soft rounded windows and warm sunset dunes.', 'ar': 'شريط عائم في الوسط ونوافذ ناعمة وكثبان الغروب الدافئة.'},
        {
            'colors': {
                'accent': '#ff7a59', 'accent2': '#ffb36b', 'taskbar': 'rgba(52, 30, 60, 0.42)', 'taskbarPanel': 'rgba(255, 255, 255, 0)',
                'windowBar': 'rgba(44, 32, 52, 0.95)', 'windowBarText': '#fff1e8', 'clockAccent': '#ff7a59',
            },
            'radius': {'window': 14}, 'blur': 34, 'font': 'rounded',
            'taskbar': {'style': 'floating', 'layout': 'center', 'height': 68},
            'icons': {'shape': 'squircle', 'start': 'icons/start.png'},
        },
        wallpaper={'file': 'wallpapers/dunes.jpg', 'dark': False},
    ))

    # Neon Arena (gaming) -----------------------------------------------------------------
    f = os.path.join(out, 'tt.neon-arena')
    save_jpg(synthwave(), os.path.join(f, 'wallpapers/synthwave.jpg'))
    icon_tile(os.path.join(f, 'icons/start.png'), '#ff2e88', '#7a2cff', 'play', radius=0.5)
    icon_tile(os.path.join(f, 'icons/settings.png'), '#3a0d5c', '#ff2e88', 'gear', radius=0.5)
    icon_tile(os.path.join(f, 'icons/phone.png'), '#7a2cff', '#ff2e88', 'phone', radius=0.5)
    write_theme(f, base_theme(
        'tt.neon-arena',
        {'en': 'Neon Arena', 'ar': 'ساحة النيون'},
        {'en': 'Hot pink neon, a retro sunset grid and round icons. Made for game nights.', 'ar': 'نيون وردي وشبكة غروب كلاسيكية وأيقونات دائرية. لليالي الألعاب.'},
        {
            'colors': {
                'accent': '#ff2e88', 'accent2': '#8a2cff', 'glassDark': 'rgba(24, 6, 40, 0.62)', 'glassDarkBorder': 'rgba(255, 46, 136, 0.3)',
                'taskbar': 'rgba(14, 4, 26, 0.88)', 'taskbarPanel': 'rgba(255, 46, 136, 0.1)', 'windowBar': 'rgba(24, 8, 40, 0.98)',
                'windowBarText': '#ffd6ec', 'clockAccent': '#ff2e88',
            },
            'radius': {'window': 10}, 'blur': 16, 'font': 'system',
            'taskbar': {'style': 'solid', 'layout': 'center', 'height': 60},
            'icons': {'shape': 'circle', 'start': 'icons/start.png', 'apps': {'com.android.settings': 'icons/settings.png', '__mirror__': 'icons/phone.png'}},
        },
        wallpaper={'file': 'wallpapers/synthwave.jpg', 'dark': True},
    ))

    # Paper Calm (minimal) -----------------------------------------------------------------
    f = os.path.join(out, 'tt.paper-calm')
    save_jpg(paper(), os.path.join(f, 'wallpapers/paper.jpg'))
    icon_tile(os.path.join(f, 'icons/start.png'), '#3f7d5c', '#8fb39a', 'leaf', radius=0.16)
    write_theme(f, base_theme(
        'tt.paper-calm',
        {'en': 'Paper Calm', 'ar': 'ورق هادئ'},
        {'en': 'Warm paper tones, soft shapes and a quiet serif font. Less noise, more focus.', 'ar': 'ألوان ورق دافئة وأشكال ناعمة وخط هادئ. تشتيت أقل وتركيز أكثر.'},
        {
            'colors': {
                'accent': '#3f7d5c', 'accent2': '#8fb39a', 'glassDark': 'rgba(48, 44, 40, 0.58)', 'taskbarPanel': 'rgba(48, 44, 40, 0.6)',
                'windowBar': 'rgba(52, 48, 44, 0.96)', 'windowBarText': '#f6f1ea', 'clockAccent': '#c46b4f',
            },
            'radius': {'window': 12}, 'blur': 22, 'font': 'serif',
            'taskbar': {'style': 'transparent', 'layout': 'center', 'height': 60},
            'icons': {'shape': 'rounded', 'start': 'icons/start.png'},
        },
        wallpaper={'file': 'wallpapers/paper.jpg', 'dark': False},
    ))

    # Horizons (wallpaper pack) -------------------------------------------------------------
    f = os.path.join(out, 'tt.horizons-wallpapers')
    names = {'dawn': ('Dawn', 'فجر'), 'noon': ('Noon', 'ظهيرة'), 'dusk': ('Dusk', 'غسق'), 'night': ('Night', 'ليل'), 'mist': ('Mist', 'ضباب')}
    walls = []
    for key, (en, ar) in names.items():
        save_jpg(dunes(key), os.path.join(f, f'wallpapers/horizon-{key}.jpg'))
        walls.append({'file': f'wallpapers/horizon-{key}.jpg', 'dark': key in ('dusk', 'night'), 'name': {'en': en, 'ar': ar}})
    write_theme(f, base_theme(
        'tt.horizons-wallpapers',
        {'en': 'Horizons', 'ar': 'آفاق'},
        {'en': 'Five calm landscapes for every time of day. Wallpapers only: your skin stays the same.', 'ar': 'خمسة مناظر هادئة لكل وقت من اليوم. خلفيات فقط: يبقى السكن كما هو.'},
        type='wallpapers',
        wallpapers=walls,
    ))

    # Midnight Gold (Pro demo: preview only, never packaged or published) -----------------------
    if pro_out:
        f = os.path.join(pro_out, 'tt.midnight-gold')
        save_jpg(midnight(), os.path.join(f, 'wallpapers/midnight.jpg'))
        icon_tile(os.path.join(f, 'icons/start.png'), '#e0b04f', '#8a6420', 'sparkle')
        write_theme(f, base_theme(
            'tt.midnight-gold',
            {'en': 'Midnight Gold', 'ar': 'ذهب منتصف الليل'},
            {'en': 'Black glass and gold constellations.', 'ar': 'زجاج أسود ونجوم ذهبية.'},
            {
                'colors': {
                    'accent': '#e0b04f', 'accent2': '#f5d58b', 'glassDark': 'rgba(6, 8, 14, 0.7)', 'glassDarkBorder': 'rgba(224, 176, 79, 0.25)',
                    'taskbar': 'rgba(6, 8, 14, 0.7)', 'windowBar': 'rgba(10, 12, 20, 0.98)', 'windowBarText': '#f5e6c4', 'clockAccent': '#e0b04f',
                },
                'radius': {'window': 14}, 'blur': 28, 'font': 'serif',
                'taskbar': {'style': 'floating', 'layout': 'center', 'height': 64},
                'icons': {'shape': 'circle', 'start': 'icons/start.png'},
            },
            wallpaper={'file': 'wallpapers/midnight.jpg', 'dark': True},
        ))


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', '..', 'skins', 'src'))
    ap.add_argument('--pro-out', default='')
    a = ap.parse_args()
    build(os.path.abspath(a.out), os.path.abspath(a.pro_out) if a.pro_out else '')
    print('demo skins written to', os.path.abspath(a.out))
