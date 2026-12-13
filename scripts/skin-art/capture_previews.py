#!/usr/bin/env python3
"""Makes preview/preview.jpg for skins in skins/src by screenshotting TT Desk's demo mode with the
skin applied. Optional tooling for the demo skins (authors can use any screenshot instead).
The browser reads the repository files directly (no web server is started).

    python3 scripts/skin-art/capture_previews.py [skin-id ...]

Needs Python 3 with Playwright (and a Chrome/Chromium), plus Pillow.
"""
import asyncio
import glob
import json
import os
import sys

from PIL import Image
from playwright.async_api import async_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
BASE = 'http://ttdesk.local'
TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
         '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml'}


async def serve_repo(route):
    rel = route.request.url.split(BASE, 1)[1].split('?', 1)[0].lstrip('/')
    path = os.path.normpath(os.path.join(ROOT, rel))
    if not path.startswith(ROOT + os.sep) or not os.path.isfile(path):
        await route.fulfill(status=404, body='not found')
        return
    with open(path, 'rb') as f:
        await route.fulfill(status=200, body=f.read(), headers={'content-type': TYPES.get(os.path.splitext(path)[1].lower(), 'application/octet-stream')})
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
OPEN = 'com.spotify.music'
# skins whose preview shows the app list (their icon pack and launcher) instead of an open app
SHOW_APPS = {'tt.glacier-tiles', 'tt.neon-arena', 'tt.onyx', 'tt.paper-calm'}
# skins whose preview shows the bare desktop (wallpaper, dock and widgets)
SHOW_DESKTOP = {'tt.breeze-dock'}


async def capture(browser, skin_id, out):
    page = await browser.new_page(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    await page.route(BASE + '/**', serve_repo)
    opener = '' if skin_id in SHOW_APPS or skin_id in SHOW_DESKTOP else f'&open={OPEN}'
    await page.goto(f'{BASE}/src/renderer/index.html?demo=1&lang=en&serial=DEMO-S24{opener}')
    await page.wait_for_timeout(2500)
    await page.evaluate("""async (id) => {
        const b = await import('/src/renderer/js/bridge.js');
        const s = await import('/src/renderer/js/ui/skinstore.js');
        await b.dd.invoke('skins:install', id);
        s.useSkinState(await b.dd.invoke('skins:apply', id));
    }""", skin_id)
    await page.wait_for_timeout(1800)
    if skin_id in SHOW_APPS:
        await page.evaluate("async () => (await import('/src/renderer/js/ui/drawer.js')).toggleDrawer(true)")
        await page.wait_for_timeout(700)
    tmp = out + '.png'
    await page.screenshot(path=tmp)
    await page.close()
    Image.open(tmp).convert('RGB').resize((1280, 800), Image.LANCZOS).save(out, 'JPEG', quality=86, optimize=True, progressive=True)
    os.remove(tmp)


def wallpaper_collage(folder, out):
    theme = json.load(open(os.path.join(folder, 'theme.json'), encoding='utf-8'))
    files = [os.path.join(folder, w['file']) for w in theme['wallpapers']]
    W, H = 1280, 800
    sheet = Image.new('RGB', (W, H), (18, 22, 32))
    big = Image.open(files[0]).resize((W, int(W * 9 / 16)))
    sheet.paste(big.crop((0, 0, W, 560)), (0, 0))
    n = len(files) - 1
    if n > 0:
        tw = (W - 16 * (n + 1)) // n
        for i, f in enumerate(files[1:]):
            im = Image.open(f).resize((tw, int(tw * 9 / 16)))
            sheet.paste(im.crop((0, 0, tw, 208)), (16 + i * (tw + 16), 576))
    sheet.save(out, 'JPEG', quality=86, optimize=True, progressive=True)


async def main(ids):
    folders = sorted(glob.glob(os.path.join(ROOT, 'skins', 'src', '*')))
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--enable-unsafe-swiftshader'])
        for folder in folders:
            skin_id = os.path.basename(folder)
            if ids and skin_id not in ids:
                continue
            theme = json.load(open(os.path.join(folder, 'theme.json'), encoding='utf-8'))
            out = os.path.join(folder, 'preview', 'preview.jpg')
            os.makedirs(os.path.dirname(out), exist_ok=True)
            if theme.get('type') == 'wallpapers':
                wallpaper_collage(folder, out)
            else:
                await capture(browser, skin_id, out)
            keep = os.path.join(folder, 'preview', '.gitkeep')
            if os.path.exists(keep):
                os.remove(keep)
            print('preview:', os.path.relpath(out, ROOT))
        await browser.close()


if __name__ == '__main__':
    asyncio.run(main(set(sys.argv[1:])))
