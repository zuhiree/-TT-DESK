#!/usr/bin/env node
// Minimal fake "adb" used by session.test.js. It answers push/forward and, for "shell ... app_process",
// stays alive and prints server-like logs. The fake device sockets are served by the test itself (FAKE_PORT).
'use strict';
const fs = require('fs');
let args = process.argv.slice(2);
if (args[0] === '-s') args = args.slice(2);
const log = (s) => fs.appendFileSync(process.env.FAKE_LOG, s + '\n');
log(args.join(' '));
const cmd = args[0];
if (cmd === 'push') {
  process.stdout.write('1 file pushed\n');
} else if (cmd === 'forward') {
  if (args[1] === '--remove') process.exit(0);
  process.stdout.write(process.env.FAKE_PORT + '\n');
} else if (cmd === 'shell') {
  if (/list_apps=true/.test(args[1])) {
    process.stdout.write('[server] INFO: List of apps:\n * Settings                       com.android.settings\n - Kodi                           org.xbmc.kodi\n');
    process.exit(0);
  }
  if (/TT_UHID_OK/.test(args[1])) {
    process.stdout.write('TT_UHID_OK\n');
    process.exit(0);
  }
  if (/__TT_CAPS__/.test(args[1])) {
    // TT Desk Gaming capability scan: one section per command, as a real device would print
    const S = '\n__TT_CAPS__\n';
    process.stdout.write(['Xiaomi', 'Phone', 'Mediatek', 'MT6899', 'mt6899', 'mt6899', 'arm64-v8a', '36', '16', 'MemTotal: 11734192 kB',
      'GLES: ARM, Mali-G720 MC7, OpenGL ES 3.2', 'feature:android.hardware.vulkan.version=4206592', 'Features : fp asimd atomics',
      'Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/fuse 236223104 84213412 151878236 36% /storage/emulated',
      'package:come.nanodata.armsx2'].join(S) + '\n');
    process.exit(0);
  }
  if (/^for d in \/sdcard\//.test(args[1]) && process.env.FAKE_DISC) {
    // TT Desk Gaming game scan: one synthetic PS2 disc at a fixed device path
    process.stdout.write(`${fs.statSync(process.env.FAKE_DISC).size}|/sdcard/PS2/Test Game.iso\n`);
    process.exit(0);
  }
  if (/^am start/.test(args[1])) {
    process.stdout.write('Starting: Intent { act=android.intent.action.VIEW }\n');
    process.exit(0);
  }
  if (/new_display=/.test(args[1])) process.stdout.write('[server] INFO: New display: 1280x800/160 (id=7)\n');
  setInterval(() => {}, 1000);
  process.on('SIGTERM', () => process.exit(0));
} else if (cmd === 'exec-out') {
  // "dd if='/sdcard/PS2/Test Game.iso' bs=N skip=N count=N" → bytes of the synthetic disc
  const m = String(args[1]).match(/^dd if='(.+)' bs=(\d+) skip=(\d+) count=(\d+)/);
  if (m && m[1] === '/sdcard/PS2/Test Game.iso' && process.env.FAKE_DISC) {
    const buf = fs.readFileSync(process.env.FAKE_DISC);
    const bs = +m[2];
    process.stdout.write(buf.subarray(+m[3] * bs, (+m[3] + +m[4]) * bs));
  }
  process.exit(0);
} else {
  process.exit(0);
}
