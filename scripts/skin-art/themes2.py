#!/usr/bin/env python3
"""theme.json, fonts and licence notes of the five free TT Desk themes (skins/src/<id>/), and their
catalog entries. Run after wallpapers2.py and symbols2.py, then capture_previews.py and
`npm run skins:build`.

    python3 scripts/skin-art/themes2.py [--fonts DIR]

--fonts: a folder holding the unpacked @fontsource-variable/<name> npm packages (each as
<name>/package/...). Fonts already in the skin folders are kept when it is not given.
All fonts used are under the SIL Open Font License 1.1; their licence text goes into NOTICE.txt.
"""
import argparse
import glob
import json
import os
import shutil

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'skins', 'src')
REPO = 'https://github.com/zuhiree/-TT-DESK'
LICENSE_NAME = 'CC0 1.0 art, OFL 1.1 fonts'
LICENSE_URL = f'{REPO}/blob/main/SKINS.md#licences-of-the-official-themes'

ROLES = ['phone', 'contacts', 'messages', 'camera', 'gallery', 'settings', 'files', 'browser', 'store', 'music',
         'video', 'clock', 'calculator', 'calendar', 'mail', 'maps', 'notes', 'weather', 'downloads', 'security']


def symbol_icons(style, shape, color):
    return {
        'shape': shape, 'style': style, 'color': color, 'symbols': True, 'start': 'icons/start.png',
        'apps': {'__mirror__': 'icons/sym-screen.png'},
        'roles': {r: f'icons/sym-{r}.png' for r in ROLES},
    }


# font file in the package <- (npm package name, file inside it)
FONTS = {
    'NotoSans.woff2': ('noto-sans', 'noto-sans-latin-wght-normal.woff2'),
    'Inter.woff2': ('inter', 'inter-latin-wght-normal.woff2'),
    'Exo2.woff2': ('exo-2', 'exo-2-latin-wght-normal.woff2'),
    'Orbitron.woff2': ('orbitron', 'orbitron-latin-wght-normal.woff2'),
    'Outfit.woff2': ('outfit', 'outfit-latin-wght-normal.woff2'),
    'JosefinSans.woff2': ('josefin-sans', 'josefin-sans-latin-wght-normal.woff2'),
    'Figtree.woff2': ('figtree', 'figtree-latin-wght-normal.woff2'),
    'Fraunces.woff2': ('fraunces', 'fraunces-latin-wght-normal.woff2'),
}

THEMES = {
    # ------------------------------------------------------------------ Windows Modern
    'tt.glacier-tiles': {
        'version': '2.0.0', 'category': 'windows', 'featured': True, 'tags': ['windows', 'tiles', 'light', 'dark', 'start menu'],
        'name': {'en': 'Glacier Tiles', 'ar': 'بلاطات الجليد'},
        'description': {
            'en': 'A crisp, modern desktop in the spirit of Windows: a centred taskbar, a Start menu, every app as a tile in its own colour, glass ribbons, and a light and a dark look.',
            'ar': 'سطح مكتب عصري وواضح بروح ويندوز: شريط مهام في الوسط، وقائمة Start، وكل تطبيق في بلاطة بلونه، وشرائط زجاجية، ومظهر فاتح وآخر داكن.'},
        'fonts': ['NotoSans.woff2'],
        'wallpaper': {'file': 'wallpapers/glacier-dark.jpg', 'dark': True, 'name': {'en': 'Glacier night', 'ar': 'الجليد ليلاً'}},
        'wallpapers': [{'file': 'wallpapers/glacier-light.jpg', 'dark': False, 'name': {'en': 'Glacier day', 'ar': 'الجليد نهاراً'}}],
        'appearance': {
            'colors': {'accent2': '#2b88d8', 'iconGlow': '#4cc2ff'},
            'fonts': {'ui': 'fonts/NotoSans.woff2'},
            'motion': {'preset': 'snappy', 'windows': 'zoom'},
            'radius': {'window': 8}, 'blur': 30, 'font': 'system',
            'taskbar': {'style': 'solid', 'layout': 'center', 'height': 54, 'position': 'bottom', 'maximized': 'solid'},
            'icons': symbol_icons('tile', 'square', 'app'),
            'launcher': {'style': 'menu'},
            'windows': {'buttons': 'windows', 'title': 'start', 'shadow': 'soft', 'border': {'width': 1, 'color': 'rgba(127, 140, 160, 0.22)'}},
            'widgets': {'clock': 'digital', 'card': 'glass', 'radius': 10},
            'variants': {
                'light': {'wallpaper': 'wallpapers/glacier-light.jpg', 'colors': {
                    'accent': '#0067c0', 'text': '#1b1b1f', 'textSoft': '#5c616b', 'glass': 'rgba(250, 251, 253, 0.8)', 'glassBorder': 'rgba(255, 255, 255, 0.75)',
                    'glassDark': 'rgba(246, 248, 251, 0.74)', 'glassDarkBorder': 'rgba(0, 0, 0, 0.08)', 'taskbar': 'rgba(240, 244, 249, 0.86)',
                    'taskbarPanel': 'rgba(255, 255, 255, 0)', 'windowBar': 'rgba(243, 244, 246, 0.98)', 'windowBarText': '#1b1b1f', 'desktopText': '#0f1a2a',
                    'clockAccent': '#0067c0', 'iconPlate': '#0067c0', 'launcher': 'rgba(242, 245, 249, 0.9)', 'panelText': '#1b1b1f', 'launcherText': '#1b1b1f'}},
                'dark': {'wallpaper': 'wallpapers/glacier-dark.jpg', 'colors': {
                    'accent': '#4cc2ff', 'glassDark': 'rgba(32, 34, 40, 0.7)', 'glassDarkBorder': 'rgba(255, 255, 255, 0.09)', 'taskbar': 'rgba(28, 30, 36, 0.86)',
                    'taskbarPanel': 'rgba(255, 255, 255, 0)', 'windowBar': 'rgba(32, 32, 36, 0.98)', 'windowBarText': '#f3f3f5', 'desktopText': '#ffffff',
                    'clockAccent': '#4cc2ff', 'iconPlate': '#1a6fd0', 'launcher': 'rgba(36, 38, 44, 0.9)', 'panelText': '#f3f3f5', 'launcherText': '#f3f3f5'}},
            },
        },
    },
    # ------------------------------------------------------------------ macOS inspired
    'tt.breeze-dock': {
        'version': '2.0.0', 'category': 'macos', 'featured': True, 'tags': ['dock', 'mac', 'dunes', 'light', 'dark'],
        'name': {'en': 'Breeze Dock', 'ar': 'نسيم الرصيف'},
        'description': {
            'en': 'A calm desktop in the spirit of the Mac: a top bar and a floating dock, glossy rounded icons in every app’s own colour, full-screen apps, and desert dunes by day or by moonlight.',
            'ar': 'سطح مكتب هادئ بروح الماك: شريط علوي و Dock عائم، وأيقونات مستديرة لامعة بلون كل تطبيق، وقائمة تطبيقات بملء الشاشة، وكثبان صحراوية نهاراً أو تحت ضوء القمر.'},
        'fonts': ['Inter.woff2'],
        'wallpaper': {'file': 'wallpapers/dunes-light.jpg', 'dark': False, 'name': {'en': 'Dunes by day', 'ar': 'الكثبان نهاراً'}},
        'wallpapers': [{'file': 'wallpapers/dunes-dark.jpg', 'dark': True, 'name': {'en': 'Dunes by night', 'ar': 'الكثبان ليلاً'}}],
        'appearance': {
            'colors': {'accent2': '#ff9f5a', 'iconGlow': '#ffb36b'},
            'fonts': {'ui': 'fonts/Inter.woff2'},
            'motion': {'preset': 'smooth', 'windows': 'zoom'},
            'radius': {'window': 12}, 'blur': 34, 'font': 'system',
            'taskbar': {'style': 'floating', 'layout': 'dock', 'height': 68, 'position': 'bottom', 'maximized': 'keep'},
            'icons': symbol_icons('plate', 'squircle', 'app'),
            'launcher': {'style': 'fullscreen'},
            'windows': {'buttons': 'mac', 'title': 'center', 'shadow': 'deep', 'border': {'width': 1, 'color': 'rgba(0, 0, 0, 0.16)'}},
            'widgets': {'clock': 'analog', 'card': 'glass', 'radius': 22},
            'variants': {
                'light': {'wallpaper': 'wallpapers/dunes-light.jpg', 'colors': {
                    'accent': '#e8664f', 'glassDark': 'rgba(255, 248, 240, 0.6)', 'glassDarkBorder': 'rgba(255, 255, 255, 0.55)', 'taskbar': 'rgba(255, 246, 236, 0.55)',
                    'taskbarPanel': 'rgba(255, 255, 255, 0.35)', 'windowBar': 'rgba(246, 242, 238, 0.97)', 'windowBarText': '#2a2220', 'desktopText': '#2a1d1d',
                    'clockAccent': '#e8664f', 'panelText': '#2a2220', 'launcher': 'rgba(253, 246, 239, 0.62)', 'launcherText': '#2a2220'}},
                'dark': {'wallpaper': 'wallpapers/dunes-dark.jpg', 'colors': {
                    'accent': '#8f8cff', 'glassDark': 'rgba(24, 24, 44, 0.58)', 'glassDarkBorder': 'rgba(255, 255, 255, 0.12)', 'taskbar': 'rgba(22, 22, 40, 0.5)',
                    'taskbarPanel': 'rgba(255, 255, 255, 0.1)', 'windowBar': 'rgba(30, 30, 46, 0.97)', 'windowBarText': '#ececf6', 'desktopText': '#ffffff',
                    'clockAccent': '#8f8cff', 'panelText': '#f2f2fa', 'launcher': 'rgba(14, 14, 32, 0.42)', 'launcherText': '#f2f2fa'}},
            },
        },
    },
    # ------------------------------------------------------------------ Gaming neon
    'tt.neon-arena': {
        'version': '2.0.0', 'category': 'gaming', 'featured': True, 'tags': ['gaming', 'neon', 'synthwave', 'dark'],
        'name': {'en': 'Neon Arena', 'ar': 'ساحة النيون'},
        'description': {
            'en': 'A gaming desktop that glows: every app becomes a neon sign in its own colour, a side taskbar, glowing windows and widgets, playful motion, and a neon city, circuit or pulse wallpaper.',
            'ar': 'سطح مكتب للألعاب يتوهج: كل تطبيق يصبح لافتة نيون بلونه، وشريط مهام جانبي، ونوافذ وأدوات متوهجة، وحركة مرحة، وخلفية مدينة نيون أو دوائر أو نبض.'},
        'fonts': ['Exo2.woff2', 'Orbitron.woff2'],
        'wallpaper': {'file': 'wallpapers/neon-city.jpg', 'dark': True, 'name': {'en': 'Neon city', 'ar': 'مدينة النيون'}},
        'wallpapers': [
            {'file': 'wallpapers/neon-circuit.jpg', 'dark': True, 'name': {'en': 'Circuit', 'ar': 'دوائر'}},
            {'file': 'wallpapers/neon-pulse.jpg', 'dark': True, 'name': {'en': 'Pulse', 'ar': 'نبض'}},
        ],
        'appearance': {
            'colors': {
                'accent': '#ff2e88', 'accent2': '#22d3ee', 'glassDark': 'rgba(18, 6, 32, 0.66)', 'glassDarkBorder': 'rgba(255, 46, 136, 0.32)',
                'taskbar': 'rgba(12, 4, 24, 0.86)', 'taskbarPanel': 'rgba(255, 46, 136, 0.08)', 'windowBar': 'rgba(20, 8, 36, 0.98)', 'windowBarText': '#ffd6ec',
                'desktopText': '#ffffff', 'clockAccent': '#ff2e88', 'iconGlow': '#ff2e88', 'launcher': 'rgba(10, 4, 20, 0.5)', 'panelText': '#ffe6f3'},
            'fonts': {'ui': 'fonts/Exo2.woff2', 'display': 'fonts/Orbitron.woff2'},
            'motion': {'preset': 'playful', 'windows': 'pop'},
            'radius': {'window': 10}, 'blur': 18, 'font': 'system',
            'taskbar': {'style': 'solid', 'layout': 'center', 'height': 64, 'position': 'left', 'maximized': 'solid'},
            'icons': symbol_icons('neon', 'circle', 'app'),
            'launcher': {'style': 'fullscreen'},
            'windows': {'buttons': 'default', 'title': 'start', 'shadow': 'glow', 'border': {'width': 1, 'color': 'rgba(255, 46, 136, 0.55)'}},
            'widgets': {'clock': 'digital', 'card': 'neon', 'radius': 14},
        },
    },
    # ------------------------------------------------------------------ Minimal dark
    'tt.onyx': {
        'version': '1.0.0', 'category': 'minimal', 'featured': False, 'tags': ['minimal', 'dark', 'black', 'elegant'],
        'name': {'en': 'Onyx', 'ar': 'أونيكس'},
        'description': {
            'en': 'Black, quiet and elegant: white line icons on dark stone, thin outlined widgets, a slim floating taskbar, calm fades, and a black satin or graphite wallpaper.',
            'ar': 'أسود وهادئ وأنيق: أيقونات بخطوط بيضاء على حجر داكن، وأدوات بإطارات رفيعة، وشريط مهام عائم نحيف، وانتقالات هادئة، وخلفية ساتان أسود أو غرافيت.'},
        'fonts': ['Outfit.woff2', 'JosefinSans.woff2'],
        'wallpaper': {'file': 'wallpapers/onyx-silk.jpg', 'dark': True, 'name': {'en': 'Black satin', 'ar': 'ساتان أسود'}},
        'wallpapers': [{'file': 'wallpapers/onyx-graphite.jpg', 'dark': True, 'name': {'en': 'Graphite', 'ar': 'غرافيت'}}],
        'appearance': {
            'colors': {
                'accent': '#d9d9de', 'accent2': '#8e8e98', 'glassDark': 'rgba(12, 12, 14, 0.5)', 'glassDarkBorder': 'rgba(255, 255, 255, 0.18)',
                'taskbar': 'rgba(14, 14, 16, 0.78)', 'taskbarPanel': 'rgba(255, 255, 255, 0.04)', 'windowBar': 'rgba(18, 18, 20, 0.98)', 'windowBarText': '#ececee',
                'desktopText': '#f4f4f6', 'clockAccent': '#ffffff', 'iconPlate': '#16161a', 'iconTint': '#ececf0', 'iconGlow': '#ffffff',
                'launcher': 'rgba(16, 16, 18, 0.9)', 'panelText': '#ececee', 'launcherText': '#ececee'},
            'fonts': {'ui': 'fonts/Outfit.woff2', 'display': 'fonts/JosefinSans.woff2'},
            'motion': {'preset': 'calm', 'windows': 'fade'},
            'radius': {'window': 14}, 'blur': 26, 'font': 'system',
            'taskbar': {'style': 'floating', 'layout': 'center', 'height': 56, 'position': 'bottom', 'maximized': 'solid'},
            'icons': symbol_icons('mono', 'squircle', 'theme'),
            'launcher': {'style': 'panel'},
            'windows': {'buttons': 'default', 'title': 'center', 'shadow': 'deep', 'border': {'width': 1, 'color': 'rgba(255, 255, 255, 0.1)'}},
            'widgets': {'clock': 'digital', 'card': 'outline', 'radius': 24},
        },
    },
    # ------------------------------------------------------------------ Modern light
    'tt.paper-calm': {
        'version': '2.0.0', 'category': 'minimal', 'featured': False, 'tags': ['light', 'calm', 'paper', 'serif', 'dark'],
        'name': {'en': 'Paper Calm', 'ar': 'ورق هادئ'},
        'description': {
            'en': 'A modern light desktop: warm paper, soft painted shapes, ink-green icons on paper plates, a gentle serif for the clock, and an evening look in deep green ink.',
            'ar': 'سطح مكتب فاتح وعصري: ورق دافئ، وأشكال مرسومة ناعمة، وأيقونات بحبر أخضر على أوراق، وخط هادئ للساعة، ومظهر مسائي بحبر أخضر داكن.'},
        'fonts': ['Figtree.woff2', 'Fraunces.woff2'],
        'wallpaper': {'file': 'wallpapers/paper-light.jpg', 'dark': False, 'name': {'en': 'Paper', 'ar': 'ورق'}},
        'wallpapers': [{'file': 'wallpapers/paper-dark.jpg', 'dark': True, 'name': {'en': 'Ink', 'ar': 'حبر'}}],
        'appearance': {
            'colors': {'accent2': '#c9765a'},
            'fonts': {'ui': 'fonts/Figtree.woff2', 'display': 'fonts/Fraunces.woff2'},
            'motion': {'preset': 'calm', 'windows': 'fade'},
            'radius': {'window': 16}, 'blur': 22, 'font': 'serif',
            'taskbar': {'style': 'floating', 'layout': 'center', 'height': 60, 'position': 'bottom', 'maximized': 'keep'},
            'icons': symbol_icons('mono', 'squircle', 'theme'),
            'launcher': {'style': 'panel'},
            'windows': {'buttons': 'mac', 'title': 'center', 'shadow': 'soft', 'border': {'width': 1, 'color': 'rgba(60, 50, 40, 0.14)'}},
            'widgets': {'clock': 'digital', 'card': 'solid', 'radius': 22},
            'variants': {
                'light': {'wallpaper': 'wallpapers/paper-light.jpg', 'colors': {
                    'accent': '#3f6b53', 'text': '#2b2a26', 'textSoft': '#6b675e', 'glass': 'rgba(250, 247, 241, 0.86)', 'glassBorder': 'rgba(255, 255, 255, 0.7)',
                    'glassDark': 'rgba(247, 243, 235, 0.9)', 'glassDarkBorder': 'rgba(60, 50, 40, 0.12)', 'taskbar': 'rgba(247, 243, 235, 0.82)',
                    'taskbarPanel': 'rgba(255, 255, 255, 0)', 'windowBar': 'rgba(243, 238, 229, 0.98)', 'windowBarText': '#2b2a26', 'desktopText': '#2b2a26',
                    'clockAccent': '#3f6b53', 'iconPlate': '#f3efe7', 'iconTint': '#3f5d4c', 'launcher': 'rgba(248, 245, 239, 0.94)', 'panelText': '#2b2a26', 'launcherText': '#2b2a26'}},
                'dark': {'wallpaper': 'wallpapers/paper-dark.jpg', 'colors': {
                    'accent': '#8fbf9f', 'glassDark': 'rgba(30, 36, 32, 0.9)', 'glassDarkBorder': 'rgba(255, 255, 255, 0.08)', 'taskbar': 'rgba(26, 31, 28, 0.86)',
                    'taskbarPanel': 'rgba(255, 255, 255, 0)', 'windowBar': 'rgba(32, 38, 34, 0.98)', 'windowBarText': '#e9e4d8', 'desktopText': '#efeadf',
                    'clockAccent': '#a9d1b4', 'iconPlate': '#232a26', 'iconTint': '#cfe3d4', 'launcher': 'rgba(27, 32, 29, 0.95)', 'panelText': '#ece7db', 'launcherText': '#ece7db'}},
            },
        },
    },
}


def notice(theme_id, fonts):
    lines = [
        f'{THEMES[theme_id]["name"]["en"]} for TT Desk',
        '',
        'Wallpapers, symbols and the start button were drawn from code by',
        'scripts/skin-art/wallpapers2.py and symbols2.py. Released under CC0 1.0 (public domain):',
        'https://creativecommons.org/publicdomain/zero/1.0/',
        '',
        'Fonts (folder fonts/), each under the SIL Open Font License 1.1:',
    ]
    for f in fonts:
        lines.append(f'  {f}: {FONTS[f][0].replace("-", " ").title()}')
    return '\n'.join(lines)


def write(theme_id, spec, fonts_dir):
    folder = os.path.join(SRC, theme_id)
    os.makedirs(os.path.join(folder, 'fonts'), exist_ok=True)
    for d in ('assets', 'icons', 'preview', 'wallpapers'):
        os.makedirs(os.path.join(folder, d), exist_ok=True)
    for f in spec['fonts']:
        pkg, file = FONTS[f]
        if fonts_dir:
            src = glob.glob(os.path.join(fonts_dir, f'*{pkg}*', 'package', 'files', file))
            if not src:
                raise SystemExit(f'{file} not found under {fonts_dir}')
            shutil.copyfile(src[0], os.path.join(folder, 'fonts', f))
            lic = glob.glob(os.path.join(fonts_dir, f'*{pkg}*', 'package', 'LICENSE'))
            if lic:
                # kept next to the build only to make NOTICE.txt; never packed (fonts/ holds fonts only)
                os.makedirs('/tmp/tt-font-licences', exist_ok=True)
                shutil.copyfile(lic[0], os.path.join('/tmp/tt-font-licences', f'{theme_id}-{f}.txt'))
        if not os.path.exists(os.path.join(folder, 'fonts', f)):
            raise SystemExit(f'{theme_id}: fonts/{f} is missing (pass --fonts)')
    theme = {
        'schemaVersion': 1, 'id': theme_id, 'type': 'skin', 'name': spec['name'], 'version': spec['version'],
        'author': 'Top Tutorials', 'description': spec['description'], 'license': 'CC0-1.0 (art), OFL-1.1 (fonts)', 'minAppVersion': '1.5.0',
        'appearance': spec['appearance'], 'wallpaper': spec['wallpaper'], 'wallpapers': spec['wallpapers'], 'preview': 'preview/preview.jpg',
    }
    with open(os.path.join(folder, 'theme.json'), 'w', encoding='utf8') as fh:
        json.dump(theme, fh, indent=2, ensure_ascii=False)
        fh.write('\n')
    # licence notes at the top of the package
    texts = []
    for f in spec['fonts']:
        p = os.path.join('/tmp/tt-font-licences', f'{theme_id}-{f}.txt')
        if os.path.exists(p):
            texts.append(f'== {f}\n\n' + open(p, encoding='utf8').read().strip())
    head = notice(theme_id, spec['fonts'])
    with open(os.path.join(folder, 'NOTICE.txt'), 'w', encoding='utf8') as fh:
        fh.write(head + '\n\n' + ('\n\n' + '-' * 72 + '\n\n').join(texts) + '\n')
    with open(os.path.join(folder, 'LICENSE.txt'), 'w', encoding='utf8') as fh:
        fh.write('Artwork: CC0 1.0 (public domain), https://creativecommons.org/publicdomain/zero/1.0/\n'
                 'Fonts in fonts/: SIL Open Font License 1.1, see NOTICE.txt\n')
    print('wrote', theme_id, spec['version'])


def update_catalog():
    path = os.path.join(ROOT, 'skins', 'catalog.json')
    cat = json.load(open(path, encoding='utf8'))
    by_id = {s['id']: s for s in cat['skins']}
    order = []
    for tid, spec in THEMES.items():
        e = by_id.get(tid) or {'id': tid, 'type': 'skin', 'tier': 'free', 'preview': f'previews/{tid}.jpg',
                               'author': {'name': 'Top Tutorials', 'url': REPO}, 'source': {'name': 'TT Desk Official', 'url': REPO}}
        e.update({'name': spec['name'], 'description': spec['description'], 'version': spec['version'], 'category': spec['category'],
                  'tags': spec['tags'], 'featured': spec['featured'], 'minAppVersion': '1.5.0', 'tier': 'free',
                  'license': {'name': LICENSE_NAME, 'url': LICENSE_URL}})
        by_id[tid] = e
        order.append(tid)
    # the five free themes first, in this order; everything else keeps its place after them
    cat['skins'] = [by_id[t] for t in order] + [s for s in cat['skins'] if s['id'] not in order]
    with open(path, 'w', encoding='utf8') as fh:
        json.dump(cat, fh, indent=2, ensure_ascii=False)
        fh.write('\n')
    print('catalog: free themes', ', '.join(order))


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--fonts')
    a = ap.parse_args()
    for tid, spec in THEMES.items():
        write(tid, spec, a.fonts)
    update_catalog()
