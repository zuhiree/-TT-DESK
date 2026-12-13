#!/usr/bin/env node
// Packages every skin folder in skins/src/<id>/ into skins/packages/<id>-<version>.ttskin, copies its
// preview to skins/previews/<id>.<ext>, and writes the download/preview paths (relative to the
// catalog, so it works from main, a branch, a commit or a fork), SHA-256 and size into skins/catalog.json. Each package is unpacked and checked with exactly the same code the app
// uses before anything is written, so a skin that passes here installs in TT Desk.
//
//   npm run skins:build            build packages and update the catalog
//   npm run skins:check            verify only (CI): packages match the catalog, nothing is written
//   --base-url=https://…/skins     where skins/ is published, used for the final check (default: package.json)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { createZip } = require('./lib/zip-writer.js');
const schema = require('../src/main/skins/schema.js');
const { safeExtract } = require('../src/main/skins/zip.js');
const { SkinPackageValidator } = require('../src/main/skins/validator.js');

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKINS = path.join(ROOT, 'skins');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
const CHECK = !!args.check;
const BASE = String(args['base-url'] || path.posix.dirname((pkg.ttdesk && pkg.ttdesk.skinCatalog) || '')).replace(/\/+$/, '');
if (!/^https:\/\//.test(BASE)) throw new Error('set ttdesk.skinCatalog in package.json or pass --base-url=https://…');

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function listFiles(dir, base = '') {
  const out = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (d.name.startsWith('.')) continue; // .gitkeep, .DS_Store
    const rel = base ? `${base}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...listFiles(path.join(dir, d.name), rel));
    else if (d.isFile()) out.push(rel);
    else throw new Error(`${rel}: only regular files are allowed`);
  }
  return out;
}

// Reproducible: sorted entries, fixed dates, stored (images are compressed already)
function packFolder(dir) {
  const files = listFiles(dir);
  for (const f of files) schema.classifyPackagePath(f);
  const entries = [
    { name: 'theme.json', data: fs.readFileSync(path.join(dir, 'theme.json')), method: 'store' },
    ...schema.PACKAGE_DIRS.map((d) => ({ name: `${d}/`, dir: true })),
    ...schema.OPTIONAL_DIRS.filter((d) => files.some((f) => f.startsWith(`${d}/`))).map((d) => ({ name: `${d}/`, dir: true })),
    ...files.filter((f) => f !== 'theme.json').map((f) => ({ name: f, data: fs.readFileSync(path.join(dir, ...f.split('/'))), method: 'store' })),
  ];
  return createZip(entries);
}

async function verifyPackage(buf, entry) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ttskin-'));
  try {
    fs.writeFileSync(path.join(tmp, 'p.ttskin'), buf);
    await safeExtract(path.join(tmp, 'p.ttskin'), path.join(tmp, 'out'));
    const { theme } = await new SkinPackageValidator().validateDir(path.join(tmp, 'out'), {
      expected: { id: entry.id, version: entry.version, type: entry.type || 'skin' },
      appVersion: pkg.version,
    });
    if ((entry.minAppVersion || '0.0.0') !== theme.minAppVersion) throw new Error(`minAppVersion differs between catalog (${entry.minAppVersion}) and theme.json (${theme.minAppVersion})`);
    return theme;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const catalogFile = path.join(SKINS, 'catalog.json');
const catalog = JSON.parse(fs.readFileSync(catalogFile, 'utf8'));
const problems = [];
const keepPackages = new Set();
for (const entry of catalog.skins) {
  const src = path.join(SKINS, 'src', entry.id);
  try {
    if (fs.existsSync(path.join(src, 'theme.json'))) {
      const buf = packFolder(src);
      const theme = await verifyPackage(buf, entry);
      const name = `${entry.id}-${entry.version}.ttskin`;
      keepPackages.add(name);
      const digest = sha256(buf);
      const previewExt = path.extname(theme.preview || '').toLowerCase();
      if (!theme.preview) throw new Error('theme.json needs a "preview" image');
      const previewName = `${entry.id}${previewExt}`;
      if (CHECK) {
        if (entry.sha256 !== digest) throw new Error(`sha256 in catalog.json is out of date (run npm run skins:build)`);
        if (entry.size !== buf.length) throw new Error('size in catalog.json is out of date');
        const onDisk = path.join(SKINS, 'packages', name);
        if (!fs.existsSync(onDisk) || sha256(fs.readFileSync(onDisk)) !== digest) throw new Error(`skins/packages/${name} is missing or out of date`);
        if (entry.download !== `packages/${name}` || entry.preview !== `previews/${previewName}`) throw new Error('download/preview paths in catalog.json are out of date (run npm run skins:build)');
      } else {
        fs.mkdirSync(path.join(SKINS, 'packages'), { recursive: true });
        fs.mkdirSync(path.join(SKINS, 'previews'), { recursive: true });
        fs.writeFileSync(path.join(SKINS, 'packages', name), buf);
        fs.copyFileSync(path.join(src, ...theme.preview.split('/')), path.join(SKINS, 'previews', previewName));
        Object.assign(entry, { download: `packages/${name}`, sha256: digest, size: buf.length, preview: `previews/${previewName}` });
      }
      console.log(`${CHECK ? 'ok   ' : 'built'} ${name}  ${(buf.length / 1024).toFixed(0)} KB  ${digest.slice(0, 12)}…`);
    } else if (entry.tier === 'pro') {
      // Pro skins are listed with a preview only: their packages are never published here
      if (entry.download) throw new Error('a Pro skin must not have a public download');
      const preview = fs.readdirSync(path.join(SKINS, 'previews')).find((f) => f.startsWith(`${entry.id}.`));
      if (!preview) throw new Error(`skins/previews/${entry.id}.jpg is missing`);
      if (!CHECK) entry.preview = `previews/${preview}`;
      else if (entry.preview !== `previews/${preview}`) throw new Error('preview path in catalog.json is out of date (run npm run skins:build)');
      console.log(`${CHECK ? 'ok   ' : 'listed'} ${entry.id} (Pro, preview only)`);
    } else {
      throw new Error(`skins/src/${entry.id}/theme.json not found`);
    }
  } catch (e) {
    problems.push(`${entry.id}: ${e.message}`);
  }
}

const parsed = schema.parseCatalog(JSON.stringify(catalog), { baseUrl: `${BASE}/catalog.json` });
for (const r of parsed.rejected) problems.push(`${r.id}: ${r.reason}`);
if (problems.length) {
  console.error('\nProblems:\n  ' + problems.join('\n  '));
  process.exit(1);
}
if (!CHECK) {
  // Old versions of a package are removed: the catalog only points at the current one
  for (const f of fs.existsSync(path.join(SKINS, 'packages')) ? fs.readdirSync(path.join(SKINS, 'packages')) : []) {
    if (f.endsWith('.ttskin') && !keepPackages.has(f)) fs.rmSync(path.join(SKINS, 'packages', f));
  }
  const next = JSON.stringify(catalog, null, 2) + '\n';
  if (next !== fs.readFileSync(catalogFile, 'utf8')) {
    catalog.updated = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(catalogFile, JSON.stringify(catalog, null, 2) + '\n');
  }
}
console.log(`\n${parsed.skins.length} skins, catalog ${CHECK ? 'verified' : 'written'}: skins/catalog.json`);
