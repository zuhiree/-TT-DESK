#!/usr/bin/env node
// Downloads the components bundled with TT Desk into resources/tools/:
//   resources/tools/common/scrcpy-server          (scrcpy server v5.0.1, checksum verified)
//   resources/tools/<platform>/platform-tools/adb  (Android platform-tools from Google)
// Usage: node scripts/fetch-tools.mjs [--platform=darwin|win32|linux] [--skip-adb]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const platform = args.platform || process.platform;

const VERSION = '5.0.1';
const SERVER_URL = `https://github.com/Genymobile/scrcpy/releases/download/v${VERSION}/scrcpy-server-v${VERSION}`;
const SERVER_SHA256 = '764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536';
const PT = {
  darwin: 'https://dl.google.com/android/repository/platform-tools-latest-darwin.zip',
  win32: 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip',
  linux: 'https://dl.google.com/android/repository/platform-tools-latest-linux.zip',
};

// GitHub's download servers sometimes answer with a transient error: try a few times.
async function download(url, attempts = 5) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { redirect: 'follow' });
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (i >= attempts) throw e;
      const wait = 3000 * 2 ** (i - 1);
      console.warn(`${e.message} — retrying in ${wait / 1000}s (${i}/${attempts - 1})`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

const commonDir = path.join(ROOT, 'resources', 'tools', 'common');
const platDir = path.join(ROOT, 'resources', 'tools', platform);
fs.mkdirSync(commonDir, { recursive: true });
fs.mkdirSync(platDir, { recursive: true });

const serverPath = path.join(commonDir, 'scrcpy-server');
const haveServer = fs.existsSync(serverPath)
  && crypto.createHash('sha256').update(fs.readFileSync(serverPath)).digest('hex') === SERVER_SHA256;
if (haveServer) {
  console.log('✓ scrcpy-server already present');
} else {
  console.log(`↓ scrcpy-server v${VERSION}`);
  const buf = await download(SERVER_URL);
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  if (hash !== SERVER_SHA256) throw new Error(`scrcpy-server checksum mismatch: ${hash}`);
  fs.writeFileSync(serverPath, buf);
  console.log('✓ scrcpy-server verified');
}

if (!args['skip-adb']) {
  const adb = path.join(platDir, 'platform-tools', platform === 'win32' ? 'adb.exe' : 'adb');
  if (fs.existsSync(adb)) {
    console.log(`✓ platform-tools (${platform}) already present`);
  } else {
    console.log(`↓ Android platform-tools (${platform})`);
    const zip = path.join(platDir, 'platform-tools.zip');
    fs.writeFileSync(zip, await download(PT[platform]));
    const extract = require('extract-zip');
    await extract(zip, { dir: platDir });
    fs.unlinkSync(zip);
    if (platform !== 'win32') fs.chmodSync(adb, 0o755);
    console.log('✓ platform-tools extracted');
  }
}
console.log('Done.');
