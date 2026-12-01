'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const P = require('../src/main/parsers');

const fx = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');

test('parseDevices', () => {
  const out = `List of devices attached
R58M12ABCDE            device usb:1-1 product:beyond1lteeea model:SM_G973F device:beyond1 transport_id:3
192.168.1.20:5555      device product:p281 model:HK1_X3 device:p281 transport_id:4
emulator-5554          unauthorized usb:1-2 transport_id:5
adb-R58M-AbC._adb-tls-connect._tcp device product:x model:Pixel_7 device:panther transport_id:6
`;
  const d = P.parseDevices(out);
  assert.strictEqual(d.length, 4);
  assert.deepStrictEqual(d[0], { serial: 'R58M12ABCDE', state: 'device', model: 'SM G973F', product: 'beyond1lteeea', transport: 'usb' });
  assert.strictEqual(d[1].transport, 'wifi');
  assert.strictEqual(d[2].state, 'unauthorized');
  assert.strictEqual(d[3].transport, 'wifi');
});

test('parseDeviceInfo', () => {
  const SEP = '__DD_SEP__';
  const out = ['Xiaomi', '24069PC21G', '15', '35', 'arm64-v8a', 'Physical size: 1220x2712\nOverride size: 1080x2400', 'Physical density: 480',
    'feature:android.software.leanback', 'Redmi'].join(`\n${SEP}\n`);
  const i = P.parseDeviceInfo(out);
  assert.strictEqual(i.manufacturer, 'Xiaomi');
  assert.strictEqual(i.sdk, 35);
  assert.strictEqual(i.width, 1080);
  assert.strictEqual(i.height, 2400);
  assert.strictEqual(i.density, 480);
  assert.strictEqual(i.isTv, true);
  assert.strictEqual(i.canWindows, true);
  assert.strictEqual(i.canAudio, true);
  const tv = P.parseDeviceInfo(['Amlogic', 'HK1 X3', '9', '28', 'armeabi-v7a', 'Physical size: 1920x1080', 'Physical density: 240', '', 'HK1'].join(SEP));
  assert.strictEqual(tv.canWindows, false);
  assert.strictEqual(tv.canAudio, false);
});

test('parseBattery', () => {
  const b = P.parseBattery(`Current Battery Service state:
  AC powered: false
  USB powered: true
  Wireless powered: false
  status: 2
  present: true
  level: 72
  scale: 100
`);
  assert.deepStrictEqual(b, { level: 72, charging: true, full: false, plugged: true, present: true });
});

test('parseAppList handles long names', () => {
  const apps = P.parseAppList(fx('applist.txt'));
  assert.deepStrictEqual(apps.map((a) => a.pkg), ['com.sec.android.app.camera', 'com.android.settings', 'com.example.longname', 'com.spotify.music', 'com.whatsapp']);
  assert.strictEqual(apps[2].name, 'A Very Long System Application Name That Overflows');
  assert.strictEqual(apps[0].system, true);
  assert.strictEqual(apps[3].system, false);
  assert.strictEqual(apps[3].name, 'Spotify');
});

test('parsePackageList', () => {
  const pk = P.parsePackageList('com.netflix.ninja/.MainActivity\ncom.android.tv.settings/com.android.tv.settings.MainSettings\npackage:org.xbmc.kodi\n');
  assert.deepStrictEqual(pk, ['com.netflix.ninja', 'com.android.tv.settings', 'org.xbmc.kodi']);
  assert.strictEqual(P.prettyNameFromPackage('org.xbmc.kodi'), 'Kodi');
});

test('parseNotifications', () => {
  const n = P.parseNotifications(fx('notification.txt'));
  // group summary skipped, redacted gmail skipped, snoozed section ignored
  assert.deepStrictEqual(n.map((x) => x.pkg), ['com.whatsapp', 'com.spotify.music']);
  assert.strictEqual(n[0].title, 'Ahmed');
  assert.strictEqual(n[0].text, 'Salam! Are you coming tonight?');
  assert.strictEqual(n[0].ongoing, false);
  assert.strictEqual(n[1].title, 'Blinding Lights');
  assert.strictEqual(n[1].ongoing, true);
});

test('parseMediaSessions picks the playing session', () => {
  const m = P.parseMediaSessions(fx('media.txt'));
  assert.strictEqual(m.sessions.length, 2);
  assert.deepStrictEqual(
    { pkg: m.current.pkg, title: m.current.title, artist: m.current.artist, playing: m.current.playing },
    { pkg: 'com.spotify.music', title: 'Blinding Lights', artist: 'The Weeknd', playing: true },
  );
  assert.strictEqual(m.sessions[0].artist, 'Some channel');
});

test('parseWlanIp / mdns / version / play icon', () => {
  assert.strictEqual(P.parseWlanIp('3: wlan0: <BROADCAST>\n    inet 192.168.1.44/24 brd 192.168.1.255 scope global wlan0'), '192.168.1.44');
  assert.strictEqual(P.parseWlanIp('192.168.0.0/24 dev wlan0 proto kernel scope link src 192.168.0.12'), '192.168.0.12');
  assert.deepStrictEqual(P.parseMdnsServices('List of discovered mdns services\nadb-R58M-AbC\t_adb-tls-connect._tcp\t192.168.1.44:37011\n'),
    [{ name: 'adb-R58M-AbC', type: '_adb-tls-connect._tcp', host: '192.168.1.44', port: 37011 }]);
  assert.strictEqual(P.parseScrcpyVersion('scrcpy 5.0.1 <https://github.com/Genymobile/scrcpy>'), '5.0.1');
  assert.strictEqual(P.parseScrcpyVersion('scrcpy v3.3.4'), '3.3.4');
  assert.strictEqual(P.parsePlayStoreIcon('<meta property="og:image" content="https://play-lh.googleusercontent.com/AbC_d=s0-br30">'),
    'https://play-lh.googleusercontent.com/AbC_d=s192');
  assert.strictEqual(P.parsePlayStoreIcon('<meta property="og:image" content="https://evil.example.com/x.png">'), null);
});
