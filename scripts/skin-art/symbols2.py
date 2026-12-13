#!/usr/bin/env python3
"""Role symbols and start buttons of the TT Desk free themes.

Symbols are white line drawings on a transparent background (skins/src/<id>/icons/sym-<role>.png).
TT Desk draws them in the skin's icon style, exactly like the symbols it finds in every other app
icon, so system apps and the user's apps look alike. The line drawings are TT Desk's own
(src/renderer/js/icons.js); the start buttons are drawn here. All original, released as CC0.

    python3 scripts/skin-art/symbols2.py [skin-id ...]

Needs Node.js, and Python 3 with Playwright and a Chrome/Chromium.
"""
import asyncio
import json
import os
import subprocess
import sys

from playwright.async_api import async_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
SYM = 192
START = 256

# Line weight of the symbols per theme (in the 24-unit drawing)
WEIGHT = {'tt.glacier-tiles': 1.6, 'tt.breeze-dock': 1.9, 'tt.neon-arena': 1.75, 'tt.onyx': 1.35, 'tt.paper-calm': 1.6}

START_SVG = {
    # an ice crystal on a blue tile
    'tt.glacier-tiles': '''<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4cc2ff"/><stop offset="1" stop-color="#0063c7"/></linearGradient></defs>
      <rect x="16" y="16" width="224" height="224" rx="40" fill="url(#g)"/>
      <rect x="16" y="16" width="224" height="112" rx="40" fill="#fff" opacity="0.10"/>
      <g transform="translate(128 128)" stroke="#fff" stroke-width="13" stroke-linecap="round" fill="none">
        <g id="arm"><path d="M0 -70V70"/><path d="M0 -44l-18 -18M0 -44l18 -18M0 44l-18 18M0 44l18 18"/></g>
        <use href="#arm" transform="rotate(60)"/><use href="#arm" transform="rotate(120)"/></g>''',
    # the sun over two dunes, on a glossy squircle
    'tt.breeze-dock': '''<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb36b"/><stop offset="1" stop-color="#e0607e"/></linearGradient>
      <linearGradient id="gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.45"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      <rect x="14" y="14" width="228" height="228" rx="58" fill="url(#s)"/>
      <circle cx="128" cy="112" r="40" fill="#fff3dc"/>
      <path d="M14 168c40-26 80-30 118-10s74 18 110-6v42a58 58 0 0 1-58 48H72a58 58 0 0 1-58-58z" fill="#8a3f6e" opacity="0.85"/>
      <path d="M14 196c46-22 98-20 142 0s66 8 86-4v14a58 58 0 0 1-58 36H72a58 58 0 0 1-58-46z" fill="#5c2b57"/>
      <rect x="14" y="14" width="228" height="228" rx="58" fill="url(#gl)"/>''',
    # a neon play mark in a glowing ring
    'tt.neon-arena': '''<defs><filter id="glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <radialGradient id="bg" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#2a0c45"/><stop offset="1" stop-color="#08020f"/></radialGradient>
      <linearGradient id="n" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff2e88"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs>
      <circle cx="128" cy="128" r="112" fill="url(#bg)"/>
      <circle cx="128" cy="128" r="104" fill="none" stroke="url(#n)" stroke-width="9" filter="url(#glow)"/>
      <path d="M104 84l58 44-58 44z" fill="none" stroke="#ff6ad5" stroke-width="11" stroke-linejoin="round" filter="url(#glow)"/>''',
    # a cut gem in thin white lines on black
    'tt.onyx': '''<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#25252b"/><stop offset="1" stop-color="#0a0a0c"/></linearGradient></defs>
      <rect x="16" y="16" width="224" height="224" rx="56" fill="url(#b)"/>
      <rect x="17" y="17" width="222" height="222" rx="55" fill="none" stroke="#fff" stroke-opacity="0.18" stroke-width="2"/>
      <g fill="none" stroke="#f2f2f4" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">
        <path d="M80 98l24-30h48l24 30-48 92z"/><path d="M80 98h96M104 68l24 30 24-30M128 98v92"/></g>''',
    # a leaf on a sage plate
    'tt.paper-calm': '''<defs><linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6f9a7f"/><stop offset="1" stop-color="#3f6b53"/></linearGradient></defs>
      <rect x="16" y="16" width="224" height="224" rx="60" fill="url(#p)"/>
      <path d="M78 182c-4-72 42-112 112-114-2 70-42 116-112 114z" fill="#f4efe6"/>
      <path d="M78 182c26-40 54-66 92-92" fill="none" stroke="#3f6b53" stroke-width="8" stroke-linecap="round"/>''',
}


def role_glyphs():
    js = ("const { GLYPHS, ICON_ROLES } = await import('./src/renderer/js/icons.js');"
          "console.log(JSON.stringify({ ...Object.fromEntries(ICON_ROLES.map((r) => [r, GLYPHS[r]])), screen: GLYPHS.mirror }));")
    out = subprocess.run(['node', '--input-type=module', '-e', js], cwd=ROOT, capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def symbol_svg(paths, weight):
    # the 24-unit drawing fills 90% of the picture; TT Desk scales it to the icon
    s = SYM * 0.9 / 24
    o = (SYM - 24 * s) / 2
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{SYM}" height="{SYM}" viewBox="0 0 {SYM} {SYM}">'
            f'<g transform="translate({o} {o}) scale({s})" fill="none" stroke="#fff" stroke-width="{weight}" '
            f'stroke-linecap="round" stroke-linejoin="round">{paths}</g></svg>')


async def main(ids):
    glyphs = role_glyphs()
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        page = await browser.new_page(viewport={'width': START, 'height': START}, device_scale_factor=1)
        for skin, weight in WEIGHT.items():
            if ids and skin not in ids:
                continue
            folder = os.path.join(ROOT, 'skins', 'src', skin, 'icons')
            os.makedirs(folder, exist_ok=True)
            for role, paths in glyphs.items():
                await page.set_content(f'<html><body style="margin:0;background:transparent">{symbol_svg(paths, weight)}</body></html>')
                await page.screenshot(path=os.path.join(folder, f'sym-{role}.png'), omit_background=True, clip={'x': 0, 'y': 0, 'width': SYM, 'height': SYM})
            svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{START}" height="{START}" viewBox="0 0 256 256">{START_SVG[skin]}</svg>'
            await page.set_content(f'<html><body style="margin:0;background:transparent">{svg}</body></html>')
            await page.screenshot(path=os.path.join(folder, 'start.png'), omit_background=True, clip={'x': 0, 'y': 0, 'width': START, 'height': START})
            print('drew', len(glyphs), 'symbols and the start button for', skin)
        await browser.close()


if __name__ == '__main__':
    asyncio.run(main(sys.argv[1:]))
