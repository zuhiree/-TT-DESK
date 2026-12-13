#!/usr/bin/env python3
"""Original wallpapers of the TT Desk free themes (2560×1600), drawn from code: smooth noise,
curves and light. No third-party images are used; the results are released as CC0.

    python3 scripts/skin-art/wallpapers2.py [name ...]   (writes into skins/src/<skin>/wallpapers/)

Needs Python 3 with numpy, OpenCV (cv2), Pillow and cairocffi.
"""
import math
import os
import sys

import cairocffi as cairo
import cv2
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
W, H = 2560, 1600


# ------------------------------------------------------------------------------------- helpers
def rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32)


def coords(w=W, h=H):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    return x / w, y / h


def ramp(t, stops):
    """Maps a field t (0..1) to colors: stops = [(pos, '#hex'), ...]"""
    t = np.clip(t, 0, 1)
    out = np.empty(t.shape + (3,), np.float32)
    pos = [p for p, _ in stops]
    for c in range(3):
        out[..., c] = np.interp(t, pos, [rgb(col)[c] for _, col in stops])
    return out


def fbm(seed, scale=4, octaves=5, w=W, h=H, gain=0.5):
    """Smooth fractal noise in 0..1 (sums of up-scaled random grids)"""
    r = np.random.default_rng(seed)
    total = np.zeros((h, w), np.float32)
    amp, norm = 1.0, 0.0
    for o in range(octaves):
        gw, gh = max(2, int(scale * (2 ** o) * w / h)) + 2, max(2, int(scale * (2 ** o))) + 2
        g = r.random((gh, gw)).astype(np.float32)
        total += amp * cv2.resize(g, (w, h), interpolation=cv2.INTER_CUBIC)
        norm += amp
        amp *= gain
    total /= norm
    lo, hi = np.percentile(total, 1), np.percentile(total, 99)
    return np.clip((total - lo) / (hi - lo), 0, 1)


def glow(img, cx, cy, radius, color, strength=1.0):
    x, y = coords(img.shape[1], img.shape[0])
    d = np.sqrt(((x - cx) * img.shape[1] / img.shape[0]) ** 2 + (y - cy) ** 2)
    return img + (np.exp(-(d / radius) ** 2) * strength)[..., None] * rgb(color)


def blur(a, sigma):
    """Wide blurs are done at quarter size"""
    if sigma > 12:
        h, w = a.shape[:2]
        small = cv2.resize(a, (w // 4, h // 4), interpolation=cv2.INTER_AREA)
        small = cv2.GaussianBlur(small, (0, 0), sigma / 4)
        return cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)
    return cv2.GaussianBlur(a, (0, 0), sigma)


def vignette(img, amount=0.35, power=2.2):
    x, y = coords(img.shape[1], img.shape[0])
    d = np.sqrt(((x - 0.5) * 1.25) ** 2 + (y - 0.5) ** 2) / 0.8
    return img * (1 - amount * np.clip(d, 0, 1) ** power)[..., None]


def grain(img, amount=3.0, seed=7):
    r = np.random.default_rng(seed)
    return img + r.normal(0, amount, img.shape[:2]).astype(np.float32)[..., None]


def over(base, color, alpha):
    """Paints color (rgb array or '#hex') over base with an alpha field"""
    c = rgb(color) if isinstance(color, str) else color
    a = np.clip(alpha, 0, 1)[..., None]
    return base * (1 - a) + c * a


def cairo_layer(draw, w=W, h=H):
    """Runs draw(ctx) on a transparent surface; returns premultiplied rgb (0..255) and alpha (0..1)"""
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
    ctx = cairo.Context(surf)
    ctx.set_antialias(cairo.ANTIALIAS_BEST)
    draw(ctx)
    surf.flush()
    buf = np.frombuffer(surf.get_data(), np.uint8).reshape(h, surf.get_stride() // 4, 4)[:, :w]
    a = buf[..., 3].astype(np.float32) / 255
    col = buf[..., [2, 1, 0]].astype(np.float32)  # BGRA, premultiplied
    return col, a


def comp(base, layer):
    col, a = layer
    return base * (1 - a[..., None]) + col


def save(img, skin, name, q=88):
    path = os.path.join(ROOT, 'skins', 'src', skin, 'wallpapers', name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), 'RGB').save(path, 'JPEG', quality=q, progressive=True, subsampling=0)
    print('wrote', os.path.relpath(path, ROOT), f'{os.path.getsize(path) // 1024} KB')


def bezier_band(ctx, pts_top, pts_bottom):
    """Closed band between two smooth curves (Catmull-Rom through the points)"""
    def path(pts, move):
        p = [pts[0]] + pts + [pts[-1]]
        if move:
            ctx.move_to(*p[1])
        else:
            ctx.line_to(*p[1])
        for i in range(1, len(p) - 2):
            p0, p1, p2, p3 = p[i - 1], p[i], p[i + 1], p[i + 2]
            c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
            c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
            ctx.curve_to(*c1, *c2, *p2)
    path(pts_top, True)
    path(list(reversed(pts_bottom)), False)
    ctx.close_path()


# ------------------------------------------------------------------------------------- Glacier (Windows Modern)
def glacier(mode):
    x, y = coords()
    if mode == 'light':
        img = ramp(0.55 * y + 0.45 * x, [(0, '#f4f8fd'), (0.5, '#e2edf9'), (1, '#c9dcf2')])
        bands = ['#2f80ed', '#5aa6f5', '#8cc4ff', '#1f63c9', '#b8dcff']
    else:
        img = ramp(0.6 * y + 0.4 * (1 - x), [(0, '#030814'), (0.55, '#071731'), (1, '#0c2550')])
        img = glow(img, 0.62, 0.55, 0.55, '#0e4fa8', 0.55)
        bands = ['#1667d6', '#2f8cff', '#59c3ff', '#0d47a8', '#8fd8ff']
    r = np.random.default_rng(31)
    # Folded glass ribbons sweeping from the lower left to the upper right
    specs = [
        (0.95, 0.10, 0.30, 0.0), (1.05, 0.22, 0.22, 0.6), (1.15, 0.36, 0.16, 1.1), (0.88, 0.48, 0.12, 1.7), (1.25, 0.58, 0.09, 2.3),
    ]
    for i, (start, lift, thick, phase) in enumerate(specs):
        top, bot = [], []
        for k in range(9):
            t = k / 8
            px = -0.15 * W + t * 1.35 * W
            base = H * (start - lift - t * 0.95 + 0.10 * math.sin(t * 3.1 + phase))
            th = H * thick * (0.55 + 0.45 * math.sin(t * 2.4 + phase + 0.6) ** 2)
            top.append((px, base - th / 2))
            bot.append((px, base + th / 2 + H * 0.02 * math.sin(t * 5 + phase)))

        def shadow(ctx, top=top, bot=bot):
            bezier_band(ctx, [(a, b + 40) for a, b in top], [(a, b + 40) for a, b in bot])
            ctx.set_source_rgba(0, 0.02, 0.08, 0.35 if mode == 'dark' else 0.12)
            ctx.fill()
        col, a = cairo_layer(shadow)
        img = img * (1 - blur(a, 40)[..., None])

        c1, c2 = rgb(bands[i % len(bands)]) / 255, rgb(bands[(i + 2) % len(bands)]) / 255
        alpha = (0.80, 0.62, 0.55, 0.50, 0.42)[i] * (0.92 if mode == 'light' else 1)

        def ribbon(ctx, top=top, bot=bot, c1=c1, c2=c2, alpha=alpha):
            bezier_band(ctx, top, bot)
            g = cairo.LinearGradient(top[0][0], top[0][1], top[-1][0], top[-1][1])
            g.add_color_stop_rgba(0, *c1, alpha * 0.85)
            g.add_color_stop_rgba(0.55, *(c1 * 0.5 + c2 * 0.5), alpha)
            g.add_color_stop_rgba(1, *c2, alpha * 0.7)
            ctx.set_source(g)
            ctx.fill_preserve()
            # a light edge along the top, like the rim of a sheet of glass
            ctx.set_line_width(3)
            ctx.set_source_rgba(1, 1, 1, 0.35 if mode == 'dark' else 0.55)
            ctx.stroke()
        layer = cairo_layer(ribbon)
        img = comp(img, layer)
        # inner sheen
        sheen = blur(layer[1], 18) * 0.18
        img = img + sheen[..., None] * (255 if mode == 'light' else 160)
    if mode == 'dark':
        img = glow(img, 0.7, 0.45, 0.18, '#4cc2ff', 0.18)
    img = vignette(img, 0.18 if mode == 'light' else 0.42)
    img = grain(img, 1.6, seed=31)
    save(img, 'tt.glacier-tiles', f'glacier-{mode}.jpg')


# ------------------------------------------------------------------------------------- Breeze (macOS inspired)
def dunes(mode):
    x, y = coords()
    if mode == 'light':
        sky = ramp(y / 0.62, [(0, '#8fb8e8'), (0.45, '#f3c9a8'), (0.8, '#ffd9b0'), (1, '#ffe8c9')])
        sun = (0.30, 0.44)
        layers = ['#f0b27a', '#e39b6f', '#c97e66', '#a3625f', '#7a4a57', '#4f3348']
        haze = rgb('#ffd9b8')
    else:
        sky = ramp(y / 0.62, [(0, '#03050f'), (0.5, '#0b1433'), (0.85, '#2a2d63'), (1, '#4a3d7a')])
        sun = (0.72, 0.24)
        layers = ['#30306a', '#272659', '#1f1e4a', '#18173b', '#11112c', '#0a0a1d']
        haze = rgb('#3a3a7a')
    img = sky
    if mode == 'light':
        img = glow(img, *sun, 0.035, '#fff7e6', 3.2)
        img = glow(img, *sun, 0.25, '#ffcf99', 0.55)
    else:
        img = glow(img, *sun, 0.022, '#fffaf0', 6.0)
        img = glow(img, *sun, 0.14, '#7c86e0', 0.35)
        r = np.random.default_rng(5)
        stars = (r.random((H, W)) > 0.9993) & (y < 0.55)
        img[stars] = np.maximum(img[stars], 210 + r.random((stars.sum(), 1)) * 45)
        img = blur(img, 0.6)
    n1 = fbm(101, scale=2, octaves=4)
    n2 = fbm(202, scale=6, octaves=3)
    for i, col in enumerate(layers):
        depth = i / (len(layers) - 1)
        base = 0.50 + i * 0.085
        ridge = base + 0.055 * np.sin(x * (2.2 + i * 0.55) + i * 1.9) + 0.03 * (n1[int(H * 0.2 * (i % 4)), :][None, :] - 0.5) * (1 + i)
        ridge = ridge + 0.012 * np.sin(x * (11 + i * 2) + i)
        mask = np.clip((y - ridge) * H / 2.0, 0, 1)
        # lit and shadow sides: a soft light that follows the (smoothed) slope near the crest and
        # fades lower down, plus a gentle darkening towards the foot of each dune
        slope = cv2.GaussianBlur((np.gradient(ridge[0]) * W).astype(np.float32).reshape(1, -1), (0, 0), 90).ravel()[None, :]
        light = np.tanh(-slope * (2.2 if mode == 'light' else 1.6))
        below = np.clip(y - ridge, 0, 1)
        c = rgb(col)
        shade = c * (1 + 0.22 * light[..., None] * np.exp(-below * 7)[..., None]) * (1 - 0.22 * np.clip(below * 3.5, 0, 1)[..., None])
        shade = shade + (n2[..., None] - 0.5) * 6
        # atmospheric haze: far dunes fade into the sky colour
        h = (1 - depth) * (0.42 if mode == 'light' else 0.30)
        shade = shade * (1 - h) + haze * h
        img = img * (1 - mask[..., None]) + shade * mask[..., None]
    img = vignette(img, 0.22 if mode == 'light' else 0.38)
    img = grain(img, 2.0, seed=11)
    save(img, 'tt.breeze-dock', f'dunes-{mode}.jpg')


# ------------------------------------------------------------------------------------- Neon Arena (gaming)
def neon_city():
    x, y = coords()
    img = ramp(y / 0.6, [(0, '#05010c'), (0.55, '#1d0634'), (0.92, '#4a0c52'), (1, '#6d1462')])
    # striped sun
    cx, cy, rad = 0.5, 0.4, 0.17
    d = np.sqrt(((x - cx) * W / H) ** 2 + (y - cy) ** 2)
    t = np.clip((y - (cy - rad)) / (2 * rad), 0, 1)
    sun_col = ramp(t, [(0, '#ffe066'), (0.5, '#ff8a3d'), (1, '#ff2e88')])
    yy = (y - 0.36) * H
    stripes = (yy < 0) | (np.mod(yy, 34) > 3 + np.clip(yy, 0, None) * 0.07)
    sun = np.clip((rad - d) * H / 1.5, 0, 1) * stripes
    img = glow(img, cx, cy, 0.34, '#ff2e88', 0.38)
    img = over(img, sun_col, sun)
    # skyline: two layers of buildings with lit windows
    r = np.random.default_rng(77)
    horizon = 0.6
    for layer, (hmin, hmax, colr, light_p) in enumerate([(0.06, 0.2, '#140426', 0.05), (0.04, 0.13, '#0a0216', 0.08)]):
        px = 0
        hm = np.zeros(W, np.float32)
        while px < W:
            bw = int(r.uniform(36, 120))
            bh = r.uniform(hmin, hmax) * (0.55 + 0.9 * abs(px / W - 0.5) * 2) if layer == 0 else r.uniform(hmin, hmax)
            hm[px:px + bw] = bh
            px += bw + int(r.uniform(0, 10))
        top = horizon - hm[None, :]
        b = ((y > top) & (y < horizon)).astype(np.float32)
        img = over(img, colr, b)
        # windows
        wx = (np.mod(x * W, 14) < 5) & (np.mod(y * H, 18) < 7)
        lit = (fbm(300 + layer, scale=40, octaves=1) > 1 - light_p * 6)
        win = b * wx * lit * (y < horizon - 0.006)
        img = over(img, '#ff9ad5' if layer == 0 else '#5ee8ff', win * 0.85)
    # horizon line glow
    img = glow(img, 0.5, horizon, 0.06, '#ff2e88', 0.35)
    # perspective grid floor
    floor = y > horizon
    depth = np.where(floor, (y - horizon) / (1 - horizon), 0)
    persp = np.where(floor, (x - 0.5) / np.maximum(depth, 0.015), 0)
    vl = np.abs(np.mod(persp * 7 + 0.5, 1) - 0.5)
    vlines = np.clip(1 - vl / (0.02 / np.maximum(depth, 0.06) * 0.6 + 0.004), 0, 1)
    z = np.where(floor, 1 / np.maximum(depth, 0.015), 0)
    hl = np.abs(np.mod(z * 1.2, 1) - 0.5)
    hlines = np.clip((hl - 0.5 + 0.035 * np.clip(depth * 3, 0.3, 1)) / 0.035, 0, 1)
    lines = (np.maximum(vlines, hlines) * floor).astype(np.float32) * np.clip(depth * 4, 0, 1)
    img = img * (1 - 0.3 * floor[..., None]) + blur(lines, 6)[..., None] * rgb('#b026ff') * 0.9 + lines[..., None] * rgb('#ff6ad5') * 0.85
    img = glow(img, 0.5, horizon + 0.02, 0.1, '#ff2e88', 0.25)
    stars = (np.random.default_rng(3).random((H, W)) > 0.9992) & (y < 0.45)
    img[stars] = np.maximum(img[stars], 220)
    img = vignette(img, 0.45)
    img = grain(img, 2.2, seed=77)
    save(img, 'tt.neon-arena', 'neon-city.jpg')


def neon_circuit():
    """Tidy circuit-board traces: bundles of parallel lines with 45° bends, ending in pads"""
    x, y = coords()
    img = ramp(y, [(0, '#06020d'), (1, '#0c0418')])
    r = np.random.default_rng(12)
    cols = [(0.13, 0.83, 0.93), (1, 0.18, 0.53), (0.66, 0.33, 0.97)]
    gap = 22

    def traces(ctx):
        ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        ctx.set_line_join(cairo.LINE_JOIN_ROUND)
        for k in range(22):
            c = cols[k % len(cols)]
            n = int(r.integers(2, 6))  # lines in the bundle
            sx, sy = r.uniform(-0.1, 1.0) * W, r.uniform(0.05, 0.95) * H
            dirx = 1 if r.random() < 0.5 else -1
            segs = []
            px, py = 0.0, 0.0
            for _ in range(int(r.integers(2, 5))):
                L = r.uniform(120, 520)
                px += dirx * L
                segs.append((px, py))
                bend = r.uniform(60, 220) * (1 if r.random() < 0.5 else -1)
                px += dirx * abs(bend)
                py += bend
                segs.append((px, py))
            for j in range(n):
                off = j * gap
                ctx.move_to(sx, sy + off)
                for qx, qy in segs:
                    ctx.line_to(sx + qx, sy + qy + off)
                ctx.set_source_rgba(*c, 0.85)
                ctx.set_line_width(2.6)
                ctx.stroke()
                ex, ey = sx + segs[-1][0], sy + segs[-1][1] + off
                ctx.arc(ex, ey, 6.5, 0, 2 * math.pi)
                ctx.set_source_rgba(*c, 1)
                ctx.set_line_width(2.6)
                ctx.stroke()
                ctx.arc(sx, sy + off, 4, 0, 2 * math.pi)
                ctx.fill()
    col, a = cairo_layer(traces)
    fade = np.clip(0.25 + 1.0 * fbm(55, scale=1.6, octaves=3), 0, 1)
    col, a = col * fade[..., None], a * fade
    img = img + blur(col, 16) * 1.2 + blur(col, 4) * 0.5
    img = comp(img, (col, a))
    img = vignette(img, 0.5)
    img = grain(img, 2.0, seed=12)
    save(img, 'tt.neon-arena', 'neon-circuit.jpg')


def neon_pulse():
    x, y = coords()
    img = ramp(y, [(0, '#030108'), (0.5, '#0b0318'), (1, '#05010b')])

    def waves(ctx):
        for k in range(16):
            t = k / 15
            c = (1 - t) * np.array([1, 0.18, 0.53]) + t * np.array([0.13, 0.83, 0.93])
            ctx.move_to(0, H * 0.5)
            for i in range(0, W + 20, 16):
                u = i / W
                env = math.exp(-((u - 0.5) / 0.32) ** 2)
                yy = H * (0.5 + (0.22 * env + 0.02) * math.sin(u * (8 + t * 5) + t * 3) * math.cos(u * 3.1 - t * 2) + (t - 0.5) * 0.18 * env)
                ctx.line_to(i, yy)
            ctx.set_source_rgba(*c, 0.75)
            ctx.set_line_width(2.2)
            ctx.stroke()
    col, a = cairo_layer(waves)
    img = img + blur(col, 18) * 1.4 + blur(col, 5) * 0.7
    img = comp(img, (col, a))
    img = vignette(img, 0.5)
    img = grain(img, 2.0, seed=21)
    save(img, 'tt.neon-arena', 'neon-pulse.jpg')


# ------------------------------------------------------------------------------------- Onyx (minimal dark)
def onyx_silk():
    """Black satin: a draped height field lit from the upper left (diffuse + soft specular)"""
    x, y = coords()
    w1 = fbm(401, scale=0.9, octaves=3)
    w2 = fbm(402, scale=1.1, octaves=3)
    h = (np.sin(2 * math.pi * (x * 1.9 + y * 0.9 + 0.55 * w1))
         + 0.55 * np.sin(2 * math.pi * (x * 0.7 - y * 1.3 + 0.6 * w2) + 1.0)
         + 0.25 * np.sin(2 * math.pi * (x * 3.1 + y * 2.2 + 0.4 * w1 * w2)))
    h = cv2.GaussianBlur(h.astype(np.float32), (0, 0), 6)
    gy, gx = np.gradient(h)
    k = 55.0  # how steep the folds look
    nx, ny, nz = -gx * k, -gy * k, np.ones_like(h)
    norm = np.sqrt(nx ** 2 + ny ** 2 + nz ** 2)
    lx, ly, lz = -0.55, -0.6, 0.58
    diffuse = np.clip((nx * lx + ny * ly + nz * lz) / norm, 0, 1)
    # half vector towards the viewer for a satin sheen
    hx, hy, hz = lx, ly, lz + 1
    hn = math.sqrt(hx * hx + hy * hy + hz * hz)
    spec = np.clip((nx * hx + ny * hy + nz * hz) / (norm * hn), 0, 1) ** 28
    fall = 0.45 + 0.55 * np.clip(1.2 - (x * 0.6 + y * 0.8), 0, 1)  # light falls off to the lower right
    tone = (0.035 + 0.36 * diffuse ** 2.0 + 0.55 * spec) * fall
    # one-sided gradients at the very edge would draw thin lines: repeat the next pixels instead
    tone[:4], tone[-4:], tone[:, :4], tone[:, -4:] = tone[4:5], tone[-5:-4], tone[:, 4:5], tone[:, -5:-4]
    spec[:4], spec[-4:], spec[:, :4], spec[:, -4:] = spec[4:5], spec[-5:-4], spec[:, 4:5], spec[:, -5:-4]
    img = ramp(tone, [(0, '#020203'), (0.15, '#09090b'), (0.35, '#1c1c22'), (0.6, '#3e3e48'), (1, '#a9a7b3')])
    img = img + (spec * fall * 22)[..., None] * rgb('#d8c6a6') / 255
    img = vignette(img, 0.55)
    img = grain(img, 1.6, seed=40)
    save(img, 'tt.onyx', 'onyx-silk.jpg')


def onyx_graphite():
    x, y = coords()
    n = fbm(411, scale=3, octaves=6)
    streak = cv2.resize(np.random.default_rng(412).random((H, 160)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)
    tone = 0.18 + 0.12 * n + 0.05 * streak
    img = ramp(tone, [(0, '#050506'), (0.3, '#141417'), (0.6, '#2a2a30'), (1, '#4a4a52')])
    img = glow(img, 0.28, 0.2, 0.5, '#2e2e36', 0.6)

    def lines(ctx):
        for k in range(7):
            rr = H * (0.35 + k * 0.09)
            ctx.arc(W * 0.86, H * 1.02, rr, math.pi, 1.5 * math.pi)
            ctx.set_source_rgba(1, 1, 1, 0.06 + 0.01 * k)
            ctx.set_line_width(1.6)
            ctx.stroke()
    img = comp(img, cairo_layer(lines))
    img = vignette(img, 0.5)
    img = grain(img, 1.6, seed=41)
    save(img, 'tt.onyx', 'onyx-graphite.jpg')


# ------------------------------------------------------------------------------------- Paper Calm (modern light)
def paper(mode):
    x, y = coords()
    fibers = fbm(501, scale=30, octaves=3)
    soft = fbm(502, scale=2, octaves=3)
    if mode == 'light':
        img = ramp(0.6 * y + 0.4 * soft, [(0, '#f6f1e8'), (1, '#ebe2d3')])
        shapes = [('#9fbfa8', 0.92), ('#d9b08a', 0.85), ('#c9765a', 0.75), ('#4f7d63', 0.85), ('#e7d3b5', 0.9)]
        line = (0.24, 0.22, 0.2, 0.32)
    else:
        img = ramp(0.6 * y + 0.4 * soft, [(0, '#1b211e'), (1, '#121614')])
        shapes = [('#3e5c4b', 0.9), ('#6b5640', 0.85), ('#7a3f31', 0.8), ('#2c4a3a', 0.9), ('#3a3329', 0.9)]
        line = (0.85, 0.82, 0.74, 0.22)
    img = img + (fibers[..., None] - 0.5) * (7 if mode == 'light' else 5)
    r = np.random.default_rng(66)
    blobs = [(0.80, 0.78, 0.36), (0.97, 0.18, 0.22), (0.10, 0.92, 0.27), (0.60, 0.06, 0.09), (0.34, 0.66, 0.13)]
    for (bx, by, br), (col, alpha) in zip(blobs, shapes):
        def blob(ctx, bx=bx, by=by, br=br, col=col, alpha=alpha):
            pts = []
            n = 9
            for k in range(n):
                a = 2 * math.pi * k / n
                rr = br * H * r.uniform(0.82, 1.15)
                pts.append((bx * W + math.cos(a) * rr, by * H + math.sin(a) * rr))
            p = pts[-1:] + pts + pts[:2]
            ctx.move_to(*p[1])
            for i in range(1, len(p) - 2):
                p0, p1, p2, p3 = p[i - 1], p[i], p[i + 1], p[i + 2]
                ctx.curve_to(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, *p2)
            ctx.close_path()
            ctx.set_source_rgba(1, 1, 1, 1)
            ctx.fill()
        _, a = cairo_layer(blob)
        # paint on paper: the fibres show through a little
        img = over(img, rgb(col) * (0.97 + 0.06 * fibers[..., None]), a * alpha * (0.92 + 0.08 * fibers))

    def arcs(ctx):
        for k in range(6):
            rr = H * (0.28 + k * 0.055)
            ctx.arc(W * 0.80, H * 0.78, rr, math.pi * 1.05, math.pi * 1.62)
            ctx.set_source_rgba(*line)
            ctx.set_line_width(2.4)
            ctx.stroke()
    img = comp(img, cairo_layer(arcs))
    img = grain(img, 2.4 if mode == 'light' else 1.8, seed=66)
    img = vignette(img, 0.08 if mode == 'light' else 0.3)
    save(img, 'tt.paper-calm', f'paper-{mode}.jpg')


ALL = {
    'glacier-light': lambda: glacier('light'), 'glacier-dark': lambda: glacier('dark'),
    'dunes-light': lambda: dunes('light'), 'dunes-dark': lambda: dunes('dark'),
    'neon-city': neon_city, 'neon-circuit': neon_circuit, 'neon-pulse': neon_pulse,
    'onyx-silk': onyx_silk, 'onyx-graphite': onyx_graphite,
    'paper-light': lambda: paper('light'), 'paper-dark': lambda: paper('dark'),
}

if __name__ == '__main__':
    for name in (sys.argv[1:] or ALL):
        ALL[name]()
