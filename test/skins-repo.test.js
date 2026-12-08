'use strict';
// The official catalog in this repository: valid, and every package matches its SHA-256.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { execFileSync } = require('child_process');
const fs = require('fs');
const { parseCatalog, CATEGORIES } = require('../src/main/skins/schema');

const ROOT = path.join(__dirname, '..');

test('skins/catalog.json is valid and covers every category', () => {
  const cat = parseCatalog(fs.readFileSync(path.join(ROOT, 'skins', 'catalog.json')));
  assert.deepStrictEqual(cat.rejected, []);
  for (const c of CATEGORIES) assert.ok(cat.skins.some((s) => s.category === c && s.type === 'skin'), `no ${c} skin`);
  assert.ok(cat.skins.some((s) => s.type === 'wallpapers'), 'no wallpaper pack');
  assert.ok(cat.skins.some((s) => s.tier === 'pro' && !s.download), 'no locked Pro example');
  for (const s of cat.skins) assert.match(s.preview, /^https:\/\/raw\.githubusercontent\.com\/zuhiree\/-TT-DESK\/main\/skins\/previews\//);
});

test('packages match the catalog (npm run skins:check)', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-skins.mjs'), '--check'], { encoding: 'utf8' });
  assert.match(out, /catalog verified/);
});
