'use strict';
// Skin store formats: catalog parsing, theme.json validation, package path rules.
const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/main/skins/schema');
const f = require('./helpers/skin-fixtures');

const code = (fn) => {
  try {
    fn();
  } catch (e) {
    return e.code;
  }
  return null;
};

test('catalog: valid entries are normalised', () => {
  const cat = S.parseCatalog(JSON.stringify({ catalogVersion: 1, name: 'Official', skins: [f.catalogEntry(null)] }));
  assert.strictEqual(cat.skins.length, 1);
  const s = cat.skins[0];
  assert.deepStrictEqual(s.name, { en: 'Ocean', ar: 'المحيط' });
  assert.deepStrictEqual(s.tags, ['blue', 'calm']);
  assert.strictEqual(s.tier, 'free');
  assert.strictEqual(s.sha256, '0'.repeat(64));
  assert.strictEqual(s.source.name, 'Test catalog');
  assert.strictEqual(s.minAppVersion, '1.0.0');
});

test('catalog: one bad entry is skipped, the others stay', () => {
  const good = f.catalogEntry(null);
  const bad = [
    { ...good, id: 'Bad Id' },
    { ...good, id: 'x.http', download: 'http://cdn.example.com/x.ttskin' },
    { ...good, id: 'x.nosha', sha256: undefined },
    { ...good, id: 'x.cat', category: 'anime' },
    { ...good, id: 'x.free', download: undefined },
    { ...good, id: 'x.big', size: 500 * 1024 * 1024 },
    { ...good, id: 'x.prev', preview: 'javascript:alert(1)' },
    { ...good, id: 'x.user', download: 'https://user:pw@cdn.example.com/x.ttskin' },
    { ...good }, // duplicate id
    'not an object',
  ];
  const cat = S.parseCatalog({ catalogVersion: 1, skins: [good, ...bad] });
  assert.deepStrictEqual(cat.skins.map((s) => s.id), ['test.ocean']);
  assert.strictEqual(cat.rejected.length, bad.length);
});

test('catalog: Pro entries may come without a download', () => {
  const pro = { ...f.catalogEntry(null), id: 'test.pro', tier: 'pro', download: undefined, sha256: undefined };
  const cat = S.parseCatalog({ catalogVersion: 1, skins: [pro] });
  assert.strictEqual(cat.skins[0].tier, 'pro');
  assert.strictEqual(cat.skins[0].download, null);
});

test('catalog: wrong or newer formats are errors', () => {
  assert.strictEqual(code(() => S.parseCatalog('{nope')), 'catalog-invalid');
  assert.strictEqual(code(() => S.parseCatalog({ skins: [] })), 'catalog-invalid');
  assert.strictEqual(code(() => S.parseCatalog({ catalogVersion: 2, skins: [] })), 'catalog-newer');
  assert.strictEqual(code(() => S.parseCatalog('x'.repeat(S.LIMITS.catalogBytes + 1))), 'too-large');
});

test('catalog: relative paths resolve against the catalog address and stay inside its folder', () => {
  const base = 'https://raw.githubusercontent.com/tt/skins/0123abcd/skins/catalog.json';
  const e = f.catalogEntry(null, { preview: 'previews/ocean.jpg', download: 'packages/ocean-1.0.0.ttskin' });
  const s = S.parseCatalog({ catalogVersion: 1, skins: [e] }, { baseUrl: base }).skins[0];
  assert.strictEqual(s.preview, 'https://raw.githubusercontent.com/tt/skins/0123abcd/skins/previews/ocean.jpg');
  assert.strictEqual(s.download, 'https://raw.githubusercontent.com/tt/skins/0123abcd/skins/packages/ocean-1.0.0.ttskin');
  // full addresses still work next to relative ones
  const full = f.catalogEntry(null, { id: 'test.full' });
  assert.strictEqual(S.parseCatalog({ catalogVersion: 1, skins: [full] }, { baseUrl: base }).skins[0].preview, 'https://cdn.example.com/ocean.png');
  // without the catalog address a relative path cannot be used
  assert.strictEqual(S.parseCatalog({ catalogVersion: 1, skins: [e] }).rejected.length, 1);
  const bad = ['../other/x.ttskin', 'packages/../../x.ttskin', './x.ttskin', '/tt/other/x.ttskin', '//evil.example.com/x.ttskin', 'packages//x.ttskin',
    'packages/x.ttskin?raw=1', 'packages/x.ttskin#a', 'packages/%2e%2e/x.ttskin', 'packages\\x.ttskin', 'packages/ x.ttskin', 'http://raw.githubusercontent.com/x.ttskin'];
  for (const d of bad) {
    const r = S.parseCatalog({ catalogVersion: 1, skins: [{ ...e, download: d }] }, { baseUrl: base });
    assert.strictEqual(r.skins.length, 0, `accepted ${d}`);
  }
});

test('catalog: text is cleaned (control and bidi characters)', () => {
  const e = { ...f.catalogEntry(null), name: { en: 'Ocean\u202e\u0007 Blue   ', ar: 'محيط' } };
  const s = S.parseCatalog({ catalogVersion: 1, skins: [e] }).skins[0];
  assert.strictEqual(s.name.en, 'Ocean Blue');
});

test('theme: a valid theme is normalised', () => {
  const t = S.validateTheme(JSON.stringify(f.theme()));
  assert.strictEqual(t.appearance.colors.taskbar, 'rgba(10, 20, 30, 0.6)');
  assert.strictEqual(t.appearance.taskbar.height, 60);
  assert.deepStrictEqual(S.themeFiles(t).sort(), ['icons/settings.png', 'icons/start.png', 'preview/preview.png', 'wallpapers/main.png']);
});

test('theme: only documented properties are accepted', () => {
  assert.strictEqual(code(() => S.validateTheme(f.theme({ script: 'alert(1)' }))), 'theme-invalid');
  assert.strictEqual(code(() => S.validateTheme(f.theme({ appearance: { css: 'body{}' } }))), 'theme-invalid');
  assert.strictEqual(code(() => S.validateTheme(f.theme({ appearance: { colors: { background: '#fff' } } }))), 'theme-invalid');
  assert.strictEqual(code(() => S.validateTheme(f.theme({ appearance: { taskbar: { style: 'glass' } } }))), 'theme-invalid');
  assert.strictEqual(code(() => S.validateTheme(f.theme({ schemaVersion: 2 }))), 'theme-invalid');
});

test('theme: full makeover properties (icons for every app, roles, launcher, windows, clock, taskbar place)', () => {
  const a = {
    colors: { accent: '#0078d4', iconPlate: '#0063b1', iconGlow: 'rgba(255, 0, 200, 0.8)', iconTint: '#334155', launcher: 'rgba(32, 32, 32, 0.92)' },
    taskbar: { style: 'solid', layout: 'dock', position: 'left', height: 56 },
    icons: { shape: 'square', style: 'tile', roles: { phone: 'icons/role-phone.png', browser: 'icons/role-browser.png' } },
    launcher: { style: 'menu' },
    windows: { buttons: 'windows', title: 'start' },
    widgets: { clock: 'digital' },
  };
  const t = S.validateTheme(f.theme({ appearance: a }));
  assert.deepStrictEqual(t.appearance.taskbar, { style: 'solid', layout: 'dock', height: 56, position: 'left' });
  assert.strictEqual(t.appearance.icons.style, 'tile');
  assert.deepStrictEqual(t.appearance.icons.roles, { phone: 'icons/role-phone.png', browser: 'icons/role-browser.png' });
  assert.deepStrictEqual(t.appearance.launcher, { style: 'menu' });
  assert.deepStrictEqual(t.appearance.windows, { buttons: 'windows', title: 'start' });
  assert.deepStrictEqual(t.appearance.widgets, { clock: 'digital' });
  assert.ok(S.themeFiles(t).includes('icons/role-browser.png'), 'role icons must exist in the package');
  for (const s of ['plain', 'tile', 'plate', 'neon', 'mono', 'glass']) S.validateTheme(f.theme({ appearance: { icons: { style: s } } }));
  const bad = [
    { icons: { style: 'shiny' } },
    { icons: { roles: { youtube: 'icons/yt.png' } } }, // only known roles
    { icons: { roles: { phone: '../wallpapers/main.png' } } },
    { icons: { roles: { phone: 'wallpapers/main.png' } } }, // must be in icons/
    { icons: { roles: { phone: 'icons/phone.svg' } } },
    { taskbar: { position: 'middle' } },
    { taskbar: { layout: 'ribbon' } },
    { launcher: { style: 'menu', script: 'x' } },
    { launcher: { style: 'carousel' } },
    { windows: { buttons: 'linux' } },
    { windows: { title: 'right' } },
    { widgets: { clock: 'sundial' } },
    { widgets: { media: 'big' } },
    { colors: { iconGlow: 'url(x)' } },
  ];
  for (const appearance of bad) assert.ok(['theme-invalid', 'type-not-allowed'].includes(code(() => S.validateTheme(f.theme({ appearance })))), JSON.stringify(appearance));
});

test('theme: colors cannot carry CSS', () => {
  for (const bad of ['red; background:url(https://x)', 'url(x)', 'expression(alert(1))', '#12345', 'rgb(300, 0, 0)', 'var(--x)', '#fff}body{']) {
    assert.strictEqual(code(() => S.validateTheme(f.theme({ appearance: { colors: { accent: bad } } }))), 'theme-invalid', bad);
  }
  const ok = S.validateTheme(f.theme({ appearance: { colors: { accent: '#ABCDEF', text: 'rgba(1,2,3,0.5)' } } }));
  assert.deepStrictEqual(ok.appearance.colors, { accent: '#abcdef', text: 'rgba(1, 2, 3, 0.5)' });
});

test('theme: numbers are clamped', () => {
  const t = S.validateTheme(f.theme({ appearance: { radius: { window: 500 }, blur: -5, taskbar: { height: 10 } } }));
  assert.deepStrictEqual([t.appearance.radius.window, t.appearance.blur, t.appearance.taskbar.height], [28, 0, 48]);
});

test('theme: file references stay inside their folder and are images', () => {
  for (const p of ['../theme.json', 'wallpapers/../../x.png', '/etc/passwd', 'wallpapers\\x.png', 'icons/x.png', 'wallpapers/x.svg', 'wallpapers/x.js', 'wallpapers/']) {
    assert.ok(['theme-invalid', 'type-not-allowed'].includes(code(() => S.validateTheme(f.theme({ wallpaper: { file: p } })))), p);
  }
  assert.strictEqual(code(() => S.validateTheme(f.theme({ appearance: { icons: { apps: { 'bad pkg!': 'icons/a.png' } } } }))), 'theme-invalid');
});

test('theme: wallpaper packs cannot change the appearance', () => {
  const pack = f.theme({ type: 'wallpapers', wallpapers: [{ file: 'wallpapers/a.jpg', name: 'A' }] });
  delete pack.wallpaper;
  assert.strictEqual(code(() => S.validateTheme(pack)), 'theme-invalid');
  delete pack.appearance;
  assert.strictEqual(S.validateTheme(pack).wallpapers[0].file, 'wallpapers/a.jpg');
  assert.strictEqual(code(() => S.validateTheme({ ...pack, wallpapers: [] })), 'theme-invalid');
});

test('package paths: what is allowed, skipped or refused', () => {
  const action = (n) => {
    try {
      return S.classifyPackagePath(n).action;
    } catch (e) {
      return e.code;
    }
  };
  assert.strictEqual(action('theme.json'), 'file');
  assert.strictEqual(action('LICENSE.txt'), 'file');
  assert.strictEqual(action('wallpapers/'), 'dir');
  assert.strictEqual(action('wallpapers/night/a.jpg'), 'file');
  assert.strictEqual(action('__MACOSX/x'), 'skip');
  assert.strictEqual(action('icons/.DS_Store'), 'skip');
  assert.strictEqual(action('../evil.png'), 'zip-unsafe');
  assert.strictEqual(action('wallpapers/../../evil.png'), 'zip-unsafe');
  assert.strictEqual(action('/abs.png'), 'zip-unsafe');
  assert.strictEqual(action('C:/x.png'), 'zip-unsafe');
  assert.strictEqual(action('wallpapers\\x.png'), 'zip-unsafe');
  assert.strictEqual(action('wallpapers/con.png'), 'zip-unsafe');
  assert.strictEqual(action('wallpapers/x.png.'), 'zip-unsafe');
  for (const bad of ['wallpapers/run.exe', 'icons/x.dll', 'assets/a.js', 'assets/a.sh', 'preview/a.html', 'icons/a.svg', 'run.bat']) {
    assert.strictEqual(action(bad), 'type-not-allowed', bad);
  }
  assert.strictEqual(action('wallpapers/a.gif'), 'type-not-allowed');
  assert.strictEqual(action('scripts/a.png'), 'type-not-allowed');
  assert.strictEqual(action('notes.txt'), 'type-not-allowed');
});

test('versions and image sniffing', () => {
  assert.strictEqual(S.compareVersions('1.4.0', '1.3.9'), 1);
  assert.strictEqual(S.compareVersions('1.4.0', '1.10.0'), -1);
  assert.strictEqual(S.compareVersions('v2.0.0', '2.0.0'), 0);
  assert.strictEqual(S.imageType(f.png()), 'image/png');
  assert.strictEqual(S.imageType(Buffer.from('MZ\x90\x00 this is an exe file')), null);
  assert.ok(S.typeMatchesExt('image/png', 'a/b.png'));
  assert.ok(!S.typeMatchesExt('image/png', 'a/b.jpg'));
});

test('theme 1.5: fonts, motion, light/dark variants, borders, shadows, widget cards, taskbar on maximize', () => {
  const t = S.validateTheme(f.theme({
    minAppVersion: '1.5.0',
    appearance: {
      colors: { accent: '#3366ff' },
      fonts: { ui: 'fonts/Inter.woff2', display: 'fonts/Display.woff2' },
      motion: { preset: 'playful', windows: 'pop' },
      variants: {
        light: { colors: { glass: 'rgba(255, 255, 255, 0.7)', text: '#111111' }, wallpaper: 'wallpapers/day.jpg' },
        dark: { colors: { glass: 'rgba(10, 12, 20, 0.6)' } },
      },
      taskbar: { style: 'floating', maximized: 'solid' },
      windows: { border: { width: 2, color: '#ff00aa' }, shadow: 'glow' },
      widgets: { clock: 'digital', card: 'neon', radius: 40 },
    },
  }));
  const a = t.appearance;
  assert.deepStrictEqual(a.fonts, { ui: 'fonts/Inter.woff2', display: 'fonts/Display.woff2' });
  assert.deepStrictEqual(a.motion, { preset: 'playful', windows: 'pop' });
  assert.strictEqual(a.variants.light.wallpaper, 'wallpapers/day.jpg');
  assert.strictEqual(a.variants.dark.colors.glass, 'rgba(10, 12, 20, 0.6)');
  assert.strictEqual(a.taskbar.maximized, 'solid');
  assert.deepStrictEqual(a.windows.border, { width: 2, color: '#ff00aa' });
  assert.strictEqual(a.windows.shadow, 'glow');
  assert.strictEqual(a.widgets.radius, 32, 'clamped');
  assert.ok(S.themeFiles(t).includes('fonts/Inter.woff2'));
  assert.ok(S.themeFiles(t).includes('wallpapers/day.jpg'));

  const bad = (appearance) => code(() => S.validateTheme(f.theme({ appearance })));
  assert.strictEqual(bad({ fonts: { body: 'fonts/a.woff2' } }), 'theme-invalid', 'only ui and display fonts');
  assert.strictEqual(bad({ fonts: { ui: 'fonts/a.ttf' } }), 'type-not-allowed', 'WOFF2 only');
  assert.strictEqual(bad({ fonts: { ui: 'icons/a.woff2' } }), 'theme-invalid', 'fonts live in fonts/');
  assert.strictEqual(bad({ fonts: { ui: 'fonts/../theme.json' } }), 'theme-invalid');
  assert.strictEqual(bad({ variants: { dark: { wallpaper: 'fonts/a.woff2' } } }), 'theme-invalid', 'variant wallpaper is an image in wallpapers/');
  assert.strictEqual(bad({ variants: { dim: {} } }), 'theme-invalid', 'only light and dark');
  assert.strictEqual(bad({ variants: { light: { colors: { accent: 'red; x: url(evil)' } } } }), 'theme-invalid', 'variant colors are checked');
  assert.strictEqual(bad({ variants: { light: { icons: {} } } }), 'theme-invalid', 'variants change colors and wallpaper only');
  assert.strictEqual(bad({ motion: { preset: 'wild' } }), 'theme-invalid');
  assert.strictEqual(bad({ windows: { shadow: 'huge' } }), 'theme-invalid');
  assert.strictEqual(bad({ windows: { border: { color: 'expression(1)' } } }), 'theme-invalid');
  assert.strictEqual(bad({ widgets: { card: 'video' } }), 'theme-invalid');
  assert.strictEqual(bad({ taskbar: { maximized: 'hide' } }), 'theme-invalid');
  assert.strictEqual(S.validateTheme(f.theme({ appearance: { icons: { style: 'neon', color: 'app' } } })).appearance.icons.color, 'app');
  assert.strictEqual(bad({ icons: { color: 'rainbow' } }), 'theme-invalid');
});

test('package paths: fonts/ holds WOFF2 fonts only, and only there', () => {
  assert.strictEqual(S.classifyPackagePath('fonts/').action, 'dir');
  const ok = S.classifyPackagePath('fonts/Inter.woff2');
  assert.strictEqual(ok.action, 'file');
  assert.strictEqual(ok.font, true);
  assert.strictEqual(code(() => S.classifyPackagePath('fonts/Inter.ttf')), 'type-not-allowed');
  assert.strictEqual(code(() => S.classifyPackagePath('fonts/logo.png')), 'type-not-allowed');
  assert.strictEqual(code(() => S.classifyPackagePath('icons/Inter.woff2')), 'type-not-allowed');
  assert.strictEqual(code(() => S.classifyPackagePath('fonts/x.js')), 'type-not-allowed');
  assert.strictEqual(S.fontType(f.woff2()), 'font/woff2');
  assert.strictEqual(S.fontType(f.png()), null);
  assert.ok(S.typeMatchesExt('font/woff2', 'fonts/a.woff2'));
  assert.ok(!S.typeMatchesExt('font/woff2', 'fonts/a.png'));
});
