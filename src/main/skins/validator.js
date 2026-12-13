'use strict';
// Checks an unpacked skin before it is installed: theme.json against the documented schema, the
// required folders, every file the theme points at, and the real type of every image (by its
// first bytes, not its name). Also checks that the package is the skin the catalog announced.
const fs = require('fs');
const path = require('path');
const { SkinError, LIMITS, PACKAGE_DIRS, validateTheme, themeFiles, imageType, fontType, typeMatchesExt, compareVersions } = require('./schema');

async function readHead(file, n = 16) {
  const fh = await fs.promises.open(file, 'r');
  try {
    const buf = Buffer.alloc(n);
    const { bytesRead } = await fh.read(buf, 0, n, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

async function walk(dir, base = '') {
  const out = [];
  for (const d of await fs.promises.readdir(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${d.name}` : d.name;
    if (d.isSymbolicLink()) throw new SkinError('zip-unsafe', `symbolic links are not allowed ("${rel}")`);
    if (d.isDirectory()) out.push(...(await walk(path.join(dir, d.name), rel)));
    else if (d.isFile()) out.push(rel);
    else throw new SkinError('zip-unsafe', `special files are not allowed ("${rel}")`);
  }
  return out;
}

class SkinPackageValidator {
  // expected: { id, version, type } from the catalog entry (optional), appVersion: running TT Desk
  async validateDir(dir, { expected = null, appVersion = null } = {}) {
    const themeFile = path.join(dir, 'theme.json');
    let raw;
    try {
      const st = await fs.promises.lstat(themeFile);
      if (!st.isFile()) throw new Error();
      if (st.size > LIMITS.themeBytes) throw new SkinError('theme-invalid', 'theme.json is too large');
      raw = await fs.promises.readFile(themeFile);
    } catch (e) {
      if (e instanceof SkinError) throw e;
      throw new SkinError('theme-invalid', 'the package has no theme.json');
    }
    const theme = validateTheme(raw);
    if (expected) {
      if (expected.id && theme.id !== expected.id) throw new SkinError('theme-invalid', `the package is "${theme.id}", not "${expected.id}"`);
      if (expected.version && theme.version !== expected.version) throw new SkinError('theme-invalid', `the package is version ${theme.version}, the catalog announced ${expected.version}`);
      if (expected.type && theme.type !== expected.type) throw new SkinError('theme-invalid', 'the package type does not match the catalog');
    }
    if (appVersion && compareVersions(appVersion, theme.minAppVersion) < 0) {
      throw new SkinError('incompatible', `this skin needs TT Desk ${theme.minAppVersion} or newer`);
    }
    for (const d of PACKAGE_DIRS) {
      const st = await fs.promises.lstat(path.join(dir, d)).catch(() => null);
      if (!st || !st.isDirectory()) throw new SkinError('theme-invalid', `the package is missing the "${d}/" folder`);
    }
    const files = await walk(dir);
    // Every image must really be the image type its name says, every font a real WOFF2 font
    for (const rel of files) {
      if (!rel.includes('/')) continue; // theme.json and text files at the root are never served
      const abs = path.join(dir, ...rel.split('/'));
      if (rel.startsWith('fonts/')) {
        const st = await fs.promises.lstat(abs);
        if (st.size > LIMITS.fontBytes) throw new SkinError('too-large', `"${rel}" is larger than the ${LIMITS.fontBytes / 1024 / 1024} MB allowed for a font`);
        if (!fontType(await readHead(abs)) || !typeMatchesExt('font/woff2', rel)) throw new SkinError('type-not-allowed', `"${rel}" is not a real WOFF2 font`);
        continue;
      }
      const type = imageType(await readHead(abs));
      if (!type || !typeMatchesExt(type, rel)) throw new SkinError('type-not-allowed', `"${rel}" is not a real ${path.extname(rel).slice(1).toUpperCase()} image`);
    }
    const present = new Set(files);
    for (const f of themeFiles(theme)) {
      if (!present.has(f)) throw new SkinError('missing-asset', `theme.json points at "${f}", which is not in the package`);
    }
    return { theme, files };
  }
}

module.exports = { SkinPackageValidator };
