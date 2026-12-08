// Taskbar layout rules and the app-role map used by skin icon packs (renderer modules, no DOM)
import test from 'node:test';
import assert from 'node:assert';

const L = await import('../src/renderer/js/ui/tblayout.js');
const I = await import('../src/renderer/js/icons.js');

test('taskbar items: every item exactly once, defaults restored, locked items stay visible', () => {
  assert.deepStrictEqual(L.normalizeItems(null), { ...L.TB_DEFAULT, hidden: [] });
  const n = L.normalizeItems({ start: ['clock', 'clock', 'bogus'], center: ['apps'], end: [], hidden: ['start', 'battery'] });
  const all = [...n.start, ...n.center, ...n.end, ...n.hidden].sort();
  assert.deepStrictEqual(all, [...L.TB_ITEMS].sort());
  assert.deepStrictEqual(n.start.slice(0, 1), ['clock']);
  assert.ok(n.center.includes('start'), 'the launcher cannot be hidden');
  assert.deepStrictEqual(n.hidden, ['battery']);
  assert.ok(!n.end.includes('clock'));
  assert.ok(L.isDefault(L.TB_DEFAULT));
  assert.ok(!L.isDefault(n));
});

test('taskbar items: move, hide and show', () => {
  let c = L.moveItem(null, 'battery', 'start', 0);
  assert.strictEqual(c.start[0], 'battery');
  assert.ok(!c.end.includes('battery'));
  c = L.moveItem(c, 'battery', 'end', 99);
  assert.strictEqual(c.end.at(-1), 'battery');
  c = L.hideItem(c, 'support');
  assert.ok(c.hidden.includes('support') && !c.end.includes('support'));
  assert.deepStrictEqual(L.hideItem(c, 'apps'), L.normalizeItems(c), 'locked items cannot be hidden');
  c = L.showItem(c, 'support');
  assert.ok(c.end.includes('support') && !c.hidden.includes('support'));
  assert.deepStrictEqual(L.moveItem(c, 'nope', 'start', 0), L.normalizeItems(c));
});

test('taskbar position: user choice, then skin, then bottom; dock only at the bottom', () => {
  assert.strictEqual(L.effectivePosition('auto', 'left'), 'left');
  assert.strictEqual(L.effectivePosition('top', 'left'), 'top');
  assert.strictEqual(L.effectivePosition('auto', null), 'bottom');
  assert.strictEqual(L.effectivePosition('sideways', 'nowhere'), 'bottom');
  assert.strictEqual(L.useDock('dock', 'bottom'), true);
  assert.strictEqual(L.useDock('dock', 'left'), false);
  assert.strictEqual(L.useDock('center', 'bottom'), false);
});

test('taskbar drag: drop zone and index', () => {
  const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
  const zones = [
    { zone: 'start', rect: rect(0, 0, 200, 50), items: [{ id: 'device', rect: rect(0, 0, 100, 50) }, { id: 'nav', rect: rect(100, 0, 100, 50) }] },
    { zone: 'end', rect: rect(600, 0, 200, 50), items: [{ id: 'clock', rect: rect(600, 0, 200, 50) }] },
  ];
  assert.deepStrictEqual(L.dropTarget(zones, 120, 20, false), { zone: 'start', index: 1 });
  assert.deepStrictEqual(L.dropTarget(zones, 40, 20, false), { zone: 'start', index: 0 });
  assert.deepStrictEqual(L.dropTarget(zones, 790, 20, false), { zone: 'end', index: 1 });
  // right to left: the first item is drawn on the right
  const rtl = [{ zone: 'start', rect: rect(0, 0, 200, 50), items: [{ id: 'device', rect: rect(100, 0, 100, 50) }, { id: 'nav', rect: rect(0, 0, 100, 50) }] }];
  assert.deepStrictEqual(L.dropTarget(rtl, 120, 20, false, true), { zone: 'start', index: 1 }, 'right-to-left');
  assert.deepStrictEqual(L.dropTarget(rtl, 190, 20, false, true), { zone: 'start', index: 0 }, 'right-to-left');
  // vertical taskbar
  const v = [{ zone: 'end', rect: rect(0, 300, 60, 200), items: [{ id: 'bell', rect: rect(0, 300, 60, 100) }, { id: 'clock', rect: rect(0, 400, 60, 100) }] }];
  assert.deepStrictEqual(L.dropTarget(v, 30, 420, true), { zone: 'end', index: 1 });
});

test('skin icon packs: roles cover the system apps of the common brands, never brand apps', () => {
  assert.strictEqual(I.roleForPkg('com.android.chrome'), 'browser');
  assert.strictEqual(I.roleForPkg('com.miui.gallery'), 'gallery');
  assert.strictEqual(I.roleForPkg('com.google.android.apps.photos'), 'gallery');
  assert.strictEqual(I.roleForPkg('com.sec.android.app.camera'), 'camera');
  assert.strictEqual(I.roleForPkg('com.android.settings'), 'settings');
  assert.strictEqual(I.roleForPkg('com.mi.android.globalFileexplorer'), 'files');
  for (const brand of ['com.spotify.music', 'com.google.android.youtube', 'com.instagram.android', 'com.whatsapp', 'org.xbmc.kodi']) {
    assert.strictEqual(I.roleForPkg(brand), null, brand);
  }
  I.setIconOverrides({ 'com.whatsapp': 'skins/x/icons/wa.png' }, { browser: 'skins/x/icons/browser.png' });
  assert.strictEqual(I.skinIconUrl('com.android.chrome'), 'skins/x/icons/browser.png');
  assert.strictEqual(I.skinIconUrl('com.whatsapp'), 'skins/x/icons/wa.png', 'one app by name wins');
  assert.strictEqual(I.skinIconUrl('com.spotify.music'), null);
  I.setIconOverrides({}, {});
  assert.strictEqual(I.skinIconUrl('com.android.chrome'), null);
});

test('skin icon roles are the same list in the app and in the skin format', async () => {
  const { createRequire } = await import('node:module');
  const S = createRequire(import.meta.url)('../src/main/skins/schema.js');
  assert.deepStrictEqual(I.ICON_ROLES, S.ICON_ROLES);
});
