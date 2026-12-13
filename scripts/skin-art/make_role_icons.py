#!/usr/bin/env python3
"""Draws the role icon packs of the demo skins (skins/src/<id>/icons/role-<role>.png): one original
icon per app role (phone, camera, browser...) in each skin's style. Optional tooling for the demo skins;
authors can draw icons with any image editor. All artwork made here is original and released as CC0.

    python3 scripts/skin-art/make_role_icons.py [skin-id ...]

The line drawings come from TT Desk itself (src/renderer/js/icons.js), so Node.js is needed, plus
Python 3 with Playwright and a Chrome/Chromium (the icons are drawn as SVG and saved as PNG).
"""
import asyncio
import json
import os
import subprocess
import sys

from playwright.async_api import async_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
SIZE = 192

# A colour per role, used by the styles that colour each icon differently
ROLE_COLORS = {
    'phone': '#1fa35b', 'contacts': '#2f7cf6', 'messages': '#2a8cf0', 'camera': '#4b5563', 'gallery': '#e8546b',
    'settings': '#6b7280', 'files': '#e9a514', 'browser': '#1f8fe0', 'store': '#10a37f', 'music': '#e11d74',
    'video': '#dc2626', 'clock': '#334155', 'calculator': '#f08a24', 'calendar': '#e5484d', 'mail': '#2563eb',
    'maps': '#16a34a', 'notes': '#eab308', 'weather': '#0ea5e9', 'downloads': '#0d9488', 'security': '#15803d',
}
NEON = ['#ff2e88', '#22d3ee', '#a855f7', '#a3e635', '#fb923c']
FLUENT = {
    'phone': '#107c10', 'contacts': '#0063b1', 'messages': '#0078d4', 'camera': '#4c4a48', 'gallery': '#8764b8',
    'settings': '#5d5a58', 'files': '#c88b00', 'browser': '#0078d4', 'store': '#0063b1', 'music': '#e3008c',
    'video': '#c30052', 'clock': '#2d7d9a', 'calculator': '#4c4a48', 'calendar': '#0078d4', 'mail': '#0072c6',
    'maps': '#00a99d', 'notes': '#c88b00', 'weather': '#0099bc', 'downloads': '#038387', 'security': '#107c10',
}


def shade(hexcol, f):
    h = hexcol.lstrip('#')
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    if f >= 0:
        r, g, b = (int(c + (255 - c) * f) for c in (r, g, b))
    else:
        r, g, b = (int(c * (1 + f)) for c in (r, g, b))
    return f'#{r:02x}{g:02x}{b:02x}'


def glyph(paths, color, width=1.7, scale=0.5, extra=''):
    # the 24x24 line drawing, centred and scaled inside the 192px icon
    s = SIZE * scale / 24
    o = (SIZE - 24 * s) / 2
    return (f'<g transform="translate({o} {o}) scale({s})" fill="none" stroke="{color}" stroke-width="{width}" '
            f'stroke-linecap="round" stroke-linejoin="round" {extra}>{paths}</g>')


def icon_windows(role, paths, i):
    c = FLUENT[role]
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{SIZE}" height="{SIZE}" viewBox="0 0 {SIZE} {SIZE}">
      <rect x="6" y="6" width="180" height="180" rx="10" fill="{c}"/>
      <rect x="6" y="6" width="180" height="90" rx="10" fill="#fff" opacity="0.06"/>
      {glyph(paths, '#ffffff', 1.5, 0.46)}</svg>'''


def icon_mac(role, paths, i):
    c = ROLE_COLORS[role]
    top, bottom = shade(c, 0.32), shade(c, -0.12)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{SIZE}" height="{SIZE}" viewBox="0 0 {SIZE} {SIZE}">
      <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{top}"/><stop offset="1" stop-color="{bottom}"/></linearGradient>
      <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.45"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <filter id="d" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="#000" flood-opacity="0.28"/></filter>
      <filter id="t"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000" flood-opacity="0.25"/></filter></defs>
      <rect x="14" y="10" width="164" height="164" rx="38" fill="url(#g)" filter="url(#d)"/>
      <rect x="14" y="10" width="164" height="164" rx="38" fill="url(#s)"/>
      <rect x="14.5" y="10.5" width="163" height="163" rx="37.5" fill="none" stroke="#fff" stroke-opacity="0.35"/>
      <g transform="translate(0 -4)" filter="url(#t)">{glyph(paths, '#ffffff', 1.9, 0.5)}</g></svg>'''


def icon_neon(role, paths, i):
    c = NEON[i % len(NEON)]
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{SIZE}" height="{SIZE}" viewBox="0 0 {SIZE} {SIZE}">
      <defs><filter id="glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="5" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <radialGradient id="bg" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#1c0b2e"/><stop offset="1" stop-color="#07030d"/></radialGradient></defs>
      <circle cx="96" cy="96" r="84" fill="url(#bg)"/>
      <circle cx="96" cy="96" r="82" fill="none" stroke="{c}" stroke-width="4" filter="url(#glow)"/>
      <g filter="url(#glow)">{glyph(paths, c, 1.8, 0.46)}</g></svg>'''


def icon_mono(role, paths, i):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{SIZE}" height="{SIZE}" viewBox="0 0 {SIZE} {SIZE}">
      <defs><filter id="d" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="#3b3226" flood-opacity="0.2"/></filter></defs>
      <rect x="12" y="10" width="168" height="168" rx="40" fill="#f3efe7" filter="url(#d)"/>
      <rect x="12.5" y="10.5" width="167" height="167" rx="39.5" fill="none" stroke="#d9d1c3"/>
      <g transform="translate(0 -2)">{glyph(paths, '#3f5d4c', 1.5, 0.46)}</g></svg>'''


def icon_glass(role, paths, i):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{SIZE}" height="{SIZE}" viewBox="0 0 {SIZE} {SIZE}">
      <defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2bd4bd"/><stop offset="1" stop-color="#7b6cff"/></linearGradient>
      <linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.34"/><stop offset="1" stop-color="#ffffff" stop-opacity="0.08"/></linearGradient>
      <filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <rect x="12" y="12" width="168" height="168" rx="44" fill="#0b1426" fill-opacity="0.35"/>
      <rect x="12" y="12" width="168" height="168" rx="44" fill="url(#f)"/>
      <rect x="13.5" y="13.5" width="165" height="165" rx="42.5" fill="none" stroke="url(#b)" stroke-width="3"/>
      <g filter="url(#glow)">{glyph(paths, 'url(#b)', 1.8, 0.48)}</g></svg>'''


# The four official free themes now use symbols drawn by symbols2.py (icons.symbols); only Aurora Glass
# still uses these finished pictures.
SKINS = {
    'tt.aurora-glass': icon_glass,
}


def role_glyphs():
    js = ("const { GLYPHS, ICON_ROLES } = await import('./src/renderer/js/icons.js');"
          "console.log(JSON.stringify(Object.fromEntries(ICON_ROLES.map((r) => [r, GLYPHS[r]]))));")
    out = subprocess.run(['node', '--input-type=module', '-e', js], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


async def main(ids):
    glyphs = role_glyphs()
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        page = await browser.new_page(viewport={'width': SIZE, 'height': SIZE}, device_scale_factor=1)
        for skin, draw in SKINS.items():
            if ids and skin not in ids:
                continue
            folder = os.path.join(ROOT, 'skins', 'src', skin, 'icons')
            for i, (role, paths) in enumerate(glyphs.items()):
                await page.set_content(f'<html><body style="margin:0;background:transparent">{draw(role, paths, i)}</body></html>')
                await page.screenshot(path=os.path.join(folder, f'role-{role}.png'), omit_background=True, clip={'x': 0, 'y': 0, 'width': SIZE, 'height': SIZE})
            print('drew', len(glyphs), 'icons for', skin)
        await browser.close()


if __name__ == '__main__':
    asyncio.run(main(sys.argv[1:]))
