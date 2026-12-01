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
  if (/new_display=/.test(args[1])) process.stdout.write('[server] INFO: New display: 1280x800/160 (id=7)\n');
  setInterval(() => {}, 1000);
  process.on('SIGTERM', () => process.exit(0));
} else {
  process.exit(0);
}
