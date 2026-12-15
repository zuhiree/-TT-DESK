'use strict';
// TT Desk Gaming: device capability scan parser (src/main/parsers.js)
const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/main/parsers');

const SEP = '\n__TT_CAPS__\n';
const join = (parts) => parts.join(SEP);

// A MediaTek phone with a Mali GPU (fields as Android prints them)
const MEDIATEK = join([
  'Xiaomi',
  '2507FPN8EG',
  'Mediatek',
  'MT6899',
  'mt6899',
  'mt6899',
  'arm64-v8a',
  '36',
  '16',
  'MemTotal:       11734192 kB',
  'GLES: ARM, Mali-G720 MC7, OpenGL ES 3.2 v1.r49p1-03bet0.1d8ad1a7e1d4fd1d0f6b1f4f',
  'feature:android.hardware.vulkan.compute=0\nfeature:android.hardware.vulkan.level=1\nfeature:android.hardware.vulkan.version=4206592',
  'Features\t: fp asimd evtstrm aes pmull sha1 sha2 crc32 atomics fphp asimdhp cpuid asimdrdm lrcpc dcpop asimddp',
  'Filesystem      1K-blocks     Used Available Use% Mounted on\n/dev/fuse      236223104 84213412 151878236  36% /storage/emulated',
  'package:com.android.settings\npackage:come.nanodata.armsx2\npackage:com.armsx3.play',
]);

// A Snapdragon phone with an Adreno GPU
const SNAPDRAGON = join([
  'samsung', 'SM-S911B', 'QTI', 'SM8550', 'kalama', 'qcom', 'arm64-v8a,armeabi-v7a,armeabi', '35', '15',
  'MemTotal:        7655424 kB',
  'GLES: Qualcomm, Adreno (TM) 740, OpenGL ES 3.2 V@0676.32 (GIT@...)',
  'feature:android.hardware.vulkan.level=1\nfeature:android.hardware.vulkan.version=4206592',
  'Features\t: fp asimd evtstrm aes pmull sha1 sha2 crc32 atomics',
  'Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/fuse 116000000 50000000 66000000 44% /storage/emulated',
  'package:xendroid.compose',
]);

// A TV box with a 32-bit system, an old Mali GPU and an old toolbox df
const TVBOX = join([
  'Amlogic', 'HK1 X3', '', '', 'sm1', 'amlogic', 'armeabi-v7a,armeabi', '28', '9',
  'MemTotal:        3884852 kB',
  'GLES: ARM, Mali-G31, OpenGL ES 3.2 v1.r16p0',
  '',
  '',
  '/sdcard                 25.0G     3.2G    21.8G   4096',
  'package:org.xbmc.kodi',
]);

test('MediaTek / Mali phone', () => {
  const c = P.parseDeviceCaps(MEDIATEK);
  assert.strictEqual(c.manufacturer, 'Xiaomi');
  assert.deepStrictEqual(c.soc, { manufacturer: 'Mediatek', model: 'MT6899', platform: 'mt6899', hardware: 'mt6899' });
  assert.strictEqual(c.arm64, true);
  assert.strictEqual(c.sdk, 36);
  assert.strictEqual(c.release, '16');
  assert.strictEqual(c.ramMB, 11459);
  assert.deepStrictEqual(c.gpu, { vendor: 'mali', renderer: 'ARM, Mali-G720 MC7', modelNumber: 720 });
  assert.deepStrictEqual(c.vulkan, { supported: true, version: { major: 1, minor: 3, patch: 0 }, level: 1 });
  assert.strictEqual(c.armv81, true);
  assert.deepStrictEqual(c.storage, { totalMB: 230687, freeMB: 148319 });
  assert.deepStrictEqual(c.packages, ['com.android.settings', 'come.nanodata.armsx2', 'com.armsx3.play']);
});

test('Snapdragon / Adreno phone', () => {
  const c = P.parseDeviceCaps(SNAPDRAGON);
  assert.strictEqual(c.gpu.vendor, 'adreno');
  assert.strictEqual(c.gpu.modelNumber, 740);
  assert.strictEqual(c.soc.model, 'SM8550');
  assert.deepStrictEqual(c.abis, ['arm64-v8a', 'armeabi-v7a', 'armeabi']);
  assert.strictEqual(c.ramMB, 7476);
});

test('32-bit TV box with missing values keeps them unknown', () => {
  const c = P.parseDeviceCaps(TVBOX);
  assert.strictEqual(c.arm64, false);
  assert.strictEqual(c.soc.manufacturer, null);
  assert.strictEqual(c.soc.model, null);
  assert.deepStrictEqual(c.gpu, { vendor: 'mali', renderer: 'ARM, Mali-G31', modelNumber: 31 });
  assert.deepStrictEqual(c.vulkan, { supported: false, version: null, level: null });
  assert.strictEqual(c.armv81, null);
  assert.deepStrictEqual(c.storage, { totalMB: 25600, freeMB: 22323 });
});

test('empty output does not throw and reports nothing', () => {
  const c = P.parseDeviceCaps('');
  assert.strictEqual(c.sdk, null);
  assert.strictEqual(c.gpu, null);
  assert.strictEqual(c.storage, null);
  assert.strictEqual(c.ramMB, null);
  assert.deepStrictEqual(c.packages, []);
});

test('GPU strings from other vendors', () => {
  assert.deepStrictEqual(P.parseGpu('GLES: Samsung Electronics Co., Ltd., Samsung Xclipse 940, OpenGL ES 3.2'), { vendor: 'xclipse', renderer: 'Samsung Electronics Co., Ltd., Samsung Xclipse 940', modelNumber: 940 });
  assert.strictEqual(P.parseGpu('GLES: ARM, Immortalis-G925 MC12, OpenGL ES 3.2').modelNumber, 925);
  assert.strictEqual(P.parseGpu('GLES: Imagination Technologies, PowerVR Rogue GE8320, OpenGL ES 3.2').vendor, 'powervr');
  assert.strictEqual(P.parseGpu('nothing here'), null);
});

test('scan command has one section per field', () => {
  const cmd = P.deviceCapsCommand();
  assert.strictEqual(cmd.split('echo __TT_CAPS__').length, 15);
  assert.ok(!/[`$]/.test(cmd.replace(/\$\(/g, '')), 'no shell substitutions');
});

test('virtual controller (UHID) check: command and result', () => {
  const P = require('../src/main/parsers');
  assert.ok(P.uhidCheckCommand().includes('/dev/uhid'));
  assert.ok(!/>\s*\/dev\/uhid|echo [^|&]*>/.test(P.uhidCheckCommand().replace('3<>/dev/uhid', ''))); // opens only, never writes
  assert.deepStrictEqual(P.parseUhidCheck('TT_UHID_OK\n'), { supported: true });
  assert.deepStrictEqual(P.parseUhidCheck('TT_UHID_NO\n'), { supported: false });
  assert.deepStrictEqual(P.parseUhidCheck('/system/bin/sh: weird'), { supported: null });
});
