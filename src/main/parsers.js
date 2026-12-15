'use strict';
// Pure parsers for adb / dumpsys / scrcpy-server output. No I/O here, so they can be unit-tested.

function parseDevices(stdout) {
  const devices = [];
  for (const line of String(stdout).split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('List of devices') || line.startsWith('*')) continue;
    const m = line.match(/^(\S+)\s+(device|unauthorized|offline|recovery|sideload|bootloader|authorizing|no permissions|connecting)\b(.*)$/);
    if (!m) continue;
    const props = {};
    for (const kv of m[3].trim().split(/\s+/)) {
      const i = kv.indexOf(':');
      if (i > 0) props[kv.slice(0, i)] = kv.slice(i + 1);
    }
    const serial = m[1];
    devices.push({
      serial,
      state: m[2],
      model: (props.model || '').replace(/_/g, ' '),
      product: props.product || '',
      transport: serial.includes(':') || serial.includes('._adb-tls-connect') ? 'wifi' : 'usb',
    });
  }
  return devices;
}

const SEP = '__DD_SEP__';

function deviceInfoCommand() {
  return [
    'getprop ro.product.manufacturer', `echo ${SEP}`,
    'getprop ro.product.model', `echo ${SEP}`,
    'getprop ro.build.version.release', `echo ${SEP}`,
    'getprop ro.build.version.sdk', `echo ${SEP}`,
    'getprop ro.product.cpu.abi', `echo ${SEP}`,
    'wm size', `echo ${SEP}`,
    'wm density', `echo ${SEP}`,
    "pm list features 2>/dev/null | grep -E 'leanback|android.hardware.type.pc|android.hardware.type.television'", `echo ${SEP}`,
    'getprop ro.product.brand', `echo ${SEP}`,
    'getprop persist.security.adbinput',
  ].join('; ');
}

function parseDeviceInfo(stdout) {
  const parts = String(stdout).split(SEP).map((s) => s.trim());
  const size = (parts[5] || '').match(/(?:Override|Physical) size:\s*(\d+)x(\d+)/g) || [];
  const lastSize = size.length ? size[size.length - 1].match(/(\d+)x(\d+)/) : null;
  const dens = (parts[6] || '').match(/(?:Override|Physical) density:\s*(\d+)/g) || [];
  const lastDens = dens.length ? dens[dens.length - 1].match(/(\d+)/) : null;
  const sdk = parseInt(parts[3], 10) || 0;
  const features = parts[7] || '';
  const isTv = /leanback|type\.television/.test(features);
  const maker = `${parts[0] || ''} ${parts[8] || ''}`;
  const xiaomi = /xiaomi|redmi|poco/i.test(maker);
  const family = xiaomi ? 'xiaomi' : /oppo|realme|oneplus/i.test(maker) ? 'oppo' : /huawei|honor/i.test(maker) ? 'huawei' : /samsung/i.test(maker) ? 'samsung' : 'other';
  return {
    manufacturer: parts[0] || '',
    model: parts[1] || '',
    android: parts[2] || '',
    sdk,
    abi: parts[4] || '',
    width: lastSize ? parseInt(lastSize[1], 10) : 0,
    height: lastSize ? parseInt(lastSize[2], 10) : 0,
    density: lastDens ? parseInt(lastDens[1], 10) : 0,
    brand: parts[8] || '',
    isTv,
    canWindows: sdk >= 29, // virtual displays: Android 10+
    canAudio: sdk >= 30, // audio capture: Android 11+
    xiaomi,
    family,
    // Xiaomi blocks input injection unless "USB debugging (Security settings)" is on (persist.security.adbinput=1)
    inputMaybeBlocked: xiaomi && (parts[9] || '').trim() !== '1',
  };
}

function parseBattery(stdout) {
  const s = String(stdout);
  const num = (k) => {
    const m = s.match(new RegExp(`^\\s*${k}:\\s*(-?\\d+)`, 'm'));
    return m ? parseInt(m[1], 10) : null;
  };
  const bool = (k) => {
    const m = s.match(new RegExp(`^\\s*${k}:\\s*(true|false)`, 'm'));
    return m ? m[1] === 'true' : false;
  };
  const level = num('level');
  const scale = num('scale') || 100;
  const status = num('status');
  const plugged = bool('AC powered') || bool('USB powered') || bool('Wireless powered') || bool('Dock powered');
  return {
    level: level == null ? null : Math.round((level * 100) / scale),
    charging: status === 2 || (plugged && status !== 5 && status !== 3),
    full: status === 5,
    plugged,
    present: s.includes('present: true') || level != null,
  };
}

// scrcpy-server "list_apps=true" output
function parseAppList(stdout) {
  const apps = [];
  const lines = String(stdout).split(/\r?\n/);
  let started = false;
  let pending = null; // long names: package is printed on the next line
  for (const raw of lines) {
    const line = raw.replace(/^\[server\]\s+\w+:\s*/, '');
    if (/List of apps:/.test(line)) {
      started = true;
      continue;
    }
    if (!started) continue;
    if (pending) {
      const pkg = line.trim();
      if (/^[A-Za-z][\w]*(\.[\w]+)+$/.test(pkg)) {
        apps.push({ name: pending.name, pkg, system: pending.system });
        pending = null;
        continue;
      }
      pending = null;
    }
    const m = line.match(/^\s([*-])\s(.+)$/);
    if (!m) continue;
    const system = m[1] === '*';
    const rest = m[2];
    const pm = rest.match(/^(.*?)\s+([A-Za-z][\w]*(?:\.[\w]+)+)\s*$/);
    if (pm && pm[1].trim()) {
      apps.push({ name: pm[1].trim(), pkg: pm[2], system });
    } else {
      pending = { name: rest.trim(), system };
    }
  }
  return apps;
}

// "cmd package query-activities --brief ..." / "pm list packages" fallback
function parsePackageList(stdout) {
  const pkgs = new Set();
  for (const line of String(stdout).split(/\r?\n/)) {
    let m = line.match(/^package:(.+?)(?:=.*)?\s*$/);
    if (m) {
      pkgs.add(m[1].trim());
      continue;
    }
    m = line.trim().match(/^([A-Za-z][\w]*(?:\.[\w]+)+)\/[\w.$]+$/);
    if (m) pkgs.add(m[1]);
  }
  return [...pkgs];
}

function prettyNameFromPackage(pkg) {
  const parts = pkg.split('.').filter((p) => !['com', 'org', 'net', 'android', 'google', 'app', 'apps', 'mobile', 'www'].includes(p));
  const last = parts.length ? parts[parts.length - 1] : pkg.split('.').pop();
  return last.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b\w/g, (c) => c.toUpperCase());
}

// dumpsys notification --noredact
function cleanValue(v) {
  if (v == null) return '';
  let s = v.trim();
  if (s === 'null') return '';
  const m = s.match(/^(?:String|SpannableString|SpannedString|CharSequence|StringBuilder)\s*\((.*)\)$/s);
  if (m) s = m[1];
  else if (/^\w+\s*\[length=\d+\]$/.test(s)) return ''; // redacted value
  return s.trim();
}

function parseNotifications(stdout) {
  const text = String(stdout);
  // Limit to the active list when the section header exists
  let section = text;
  const start = text.indexOf('Notification List:');
  if (start >= 0) {
    section = text.slice(start);
    const end = section.search(/\n {2}\S[^\n]*:\s*\n|\n {2}(?:Snoozed|mArchive|Archive|Notification Archive)/);
    if (end > 0) section = section.slice(0, end);
  }
  const blocks = section.split(/\n\s*NotificationRecord\(/).slice(1);
  const out = [];
  const seen = new Set();
  for (const block of blocks) {
    const pkg = (block.match(/\bpkg=(\S+)/) || [])[1];
    if (!pkg) continue;
    let key = (block.match(/\bkey=(\S+)/) || [])[1] || '';
    key = key.replace(/:$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    const flagsHex = (block.match(/\bflags=0x([0-9a-fA-F]+)/) || [])[1];
    const flags = flagsHex ? parseInt(flagsHex, 16) : 0;
    const get = (name) => {
      const m = block.match(new RegExp(`^\\s*${name.replace(/\./g, '\\.')}=(.*)$`, 'm'));
      return m ? cleanValue(m[1]) : '';
    };
    const title = get('android.title') || get('android.title.big');
    let body = get('android.bigText') || get('android.text');
    const sub = get('android.subText');
    const when = parseInt((block.match(/\bwhen=(\d{10,})/) || [])[1] || '0', 10);
    const isGroupSummary = (flags & 0x200) !== 0;
    const ongoing = (flags & 0x2) !== 0 || (flags & 0x40) !== 0;
    if (isGroupSummary) continue;
    if (!title && !body) continue;
    if (body.length > 400) body = body.slice(0, 400) + '…';
    out.push({ key, pkg, title, text: body, subText: sub, when, ongoing });
  }
  out.sort((a, b) => b.when - a.when);
  return out;
}

// dumpsys media_session
function parseMediaSessions(stdout) {
  const text = String(stdout);
  const sessions = [];
  const stackIdx = text.indexOf('Sessions Stack');
  const body = stackIdx >= 0 ? text.slice(stackIdx) : text;
  const chunks = body.split(/\n(?=\s{4}\S.*\(userId=\d+\)\s*$)/m);
  for (const chunk of chunks) {
    const pkg = (chunk.match(/^\s*package=(\S+)/m) || [])[1];
    if (!pkg) continue;
    const active = /^\s*active=true/m.test(chunk);
    const stateM = chunk.match(/state=PlaybackState\s*\{state=(\d+)(?:,\s*position=(-?\d+))?/);
    const state = stateM ? parseInt(stateM[1], 10) : 0;
    const position = stateM && stateM[2] ? parseInt(stateM[2], 10) : 0;
    const descM = chunk.match(/^\s*metadata:.*?description=(.*)$/m);
    let title = '';
    let artist = '';
    let album = '';
    if (descM) {
      const d = descM[1].trim();
      if (d && d !== 'null') {
        const parts = d.split(', ');
        title = parts[0] === 'null' ? '' : parts[0];
        artist = parts[1] && parts[1] !== 'null' ? parts[1] : '';
        album = parts[2] && parts[2] !== 'null' ? parts.slice(2).join(', ') : '';
      }
    }
    sessions.push({ pkg, active, state, playing: state === 3 || state === 6, position, title, artist, album });
  }
  const best = sessions.find((s) => s.playing && s.title)
    || sessions.find((s) => s.playing)
    || sessions.find((s) => s.active && s.title)
    || null;
  return { sessions, current: best };
}

function parseWlanIp(stdout) {
  const s = String(stdout);
  let m = s.match(/inet (\d+\.\d+\.\d+\.\d+)\/\d+/);
  if (m && m[1] !== '127.0.0.1') return m[1];
  m = s.match(/src (\d+\.\d+\.\d+\.\d+)/);
  return m ? m[1] : null;
}

function parseMdnsServices(stdout) {
  const out = [];
  for (const line of String(stdout).split(/\r?\n/)) {
    const m = line.match(/^(\S+)\s+(_adb-tls-connect\._tcp|_adb\._tcp)\.?\s+(\d+\.\d+\.\d+\.\d+):(\d+)/);
    if (m) out.push({ name: m[1], type: m[2], host: m[3], port: parseInt(m[4], 10) });
  }
  return out;
}

function parseScrcpyVersion(stdout) {
  const m = String(stdout).match(/scrcpy\s+v?(\d+(?:\.\d+)*)/i);
  return m ? m[1] : null;
}

function parsePlayStoreIcon(html) {
  const s = String(html);
  let m = s.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i)
    || s.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:image"/i)
    || s.match(/<img[^>]+src="([^"]+)"[^>]+alt="Icon image"/i)
    || s.match(/<img[^>]+alt="Icon image"[^>]+src="([^"]+)"/i);
  if (!m) return null;
  let url = m[1].replace(/&amp;/g, '&');
  if (!/^https:\/\/play-lh\.googleusercontent\.com\//.test(url)) return null;
  url = url.replace(/=[^/]*$/, '') + '=s192';
  return url;
}

// ---------------------------------------------------------------- TT Desk Gaming: device capability scan
// One adb shell round trip that reads what emulators care about. Every field is optional: older devices
// and TV boxes lack some commands, and a missing value stays null (never guessed).
const CAPS_SEP = '__TT_CAPS__';
const CAPS_KEYS = ['manufacturer', 'model', 'socManufacturer', 'socModel', 'platform', 'hardware', 'abilist', 'sdk', 'release', 'meminfo', 'gles', 'vulkan', 'cpuFeatures', 'df', 'packages'];

// TT Desk Gaming A3b: can the shell user (the scrcpy server runs as it) open /dev/uhid? Opening and closing
// the device creates nothing. scrcpy ends the whole session if creating a virtual controller fails, so
// TT Desk checks first.
const UHID_OK = 'TT_UHID_OK';
const UHID_NO = 'TT_UHID_NO';
function uhidCheckCommand() {
  return `( exec 3<>/dev/uhid ) 2>/dev/null && echo ${UHID_OK} || echo ${UHID_NO}`;
}
function parseUhidCheck(out) {
  const s = String(out || '');
  if (s.includes(UHID_OK)) return { supported: true };
  if (s.includes(UHID_NO)) return { supported: false };
  return { supported: null };
}

function deviceCapsCommand() {
  const parts = [
    'getprop ro.product.manufacturer',
    'getprop ro.product.model',
    'getprop ro.soc.manufacturer',
    'getprop ro.soc.model',
    'getprop ro.board.platform',
    'getprop ro.hardware',
    'getprop ro.product.cpu.abilist',
    'getprop ro.build.version.sdk',
    'getprop ro.build.version.release',
    'grep MemTotal /proc/meminfo 2>/dev/null',
    'dumpsys SurfaceFlinger 2>/dev/null | grep GLES',
    'pm list features 2>/dev/null | grep -i vulkan',
    'grep -i Features /proc/cpuinfo 2>/dev/null',
    'df -k /sdcard 2>/dev/null',
    'pm list packages 2>/dev/null',
  ];
  return parts.join(`; echo ${CAPS_SEP}; `);
}

// Vulkan version as Android reports it: major << 22 | minor << 12 | patch
function decodeVulkanVersion(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return null;
  return { major: v >>> 22, minor: (v >>> 12) & 0x3ff, patch: v & 0xfff };
}

function parseGpu(gles) {
  const line = String(gles || '').split(/\r?\n/).find((l) => /GLES:/.test(l));
  if (!line) return null;
  const body = line.replace(/^.*GLES:\s*/, '');
  const cut = body.search(/,\s*OpenGL ES/i);
  const renderer = (cut > 0 ? body.slice(0, cut) : body.split(',').slice(0, 2).join(',')).trim();
  const low = renderer.toLowerCase();
  let vendor = 'other';
  let modelNumber = null;
  let m;
  if ((m = renderer.match(/Adreno[^\d]*(\d{3})/i))) {
    vendor = 'adreno';
    modelNumber = parseInt(m[1], 10);
  } else if ((m = renderer.match(/Mali-?G(\d{2,4})/i)) || (m = renderer.match(/Immortalis-?G(\d{3,4})/i))) {
    vendor = 'mali';
    modelNumber = parseInt(m[1], 10);
  } else if (/mali/i.test(low)) {
    vendor = 'mali';
  } else if ((m = renderer.match(/Xclipse\s*(\d{3})/i))) {
    vendor = 'xclipse';
    modelNumber = parseInt(m[1], 10);
  } else if (/powervr/.test(low)) {
    vendor = 'powervr';
  }
  return { vendor, renderer, modelNumber };
}

function parseDf(text) {
  // toybox: "Filesystem 1K-blocks Used Available Use% Mounted on" + data line; old toolbox: "/sdcard 12.0G 3.1G 8.9G 4096"
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const data = lines.filter((l) => !/^Filesystem/i.test(l)).pop();
  if (!data) return null;
  const cols = data.split(/\s+/);
  const nums = cols.filter((c) => /^\d+$/.test(c)).map(Number);
  if (nums.length >= 3) return { totalMB: Math.round(nums[0] / 1024), freeMB: Math.round(nums[2] / 1024) };
  const unit = (s) => {
    const mm = String(s).match(/^([\d.]+)([KMGT])$/i);
    if (!mm) return null;
    const mul = { K: 1 / 1024, M: 1, G: 1024, T: 1024 * 1024 }[mm[2].toUpperCase()];
    return Math.round(parseFloat(mm[1]) * mul);
  };
  const sized = cols.map(unit).filter((x) => x != null);
  if (sized.length >= 3) return { totalMB: sized[0], freeMB: sized[2] };
  return null;
}

function parseDeviceCaps(stdout) {
  const raw = String(stdout).split(CAPS_SEP).map((s) => s.trim());
  const get = (k) => raw[CAPS_KEYS.indexOf(k)] || '';
  const str = (k) => get(k).split(/\r?\n/)[0].trim() || null;
  const abis = get('abilist').split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
  const sdk = parseInt(get('sdk'), 10) || null;
  const mem = get('meminfo').match(/MemTotal:\s*(\d+)\s*kB/i);
  const vk = { supported: false, version: null, level: null };
  for (const line of get('vulkan').split(/\r?\n/)) {
    const v = line.match(/android\.hardware\.vulkan\.version=(\d+)/);
    if (v) {
      vk.supported = true;
      vk.version = decodeVulkanVersion(v[1]);
    }
    const lv = line.match(/android\.hardware\.vulkan\.level=(\d+)/);
    if (lv) vk.level = parseInt(lv[1], 10);
  }
  const feat = get('cpuFeatures').split(/\r?\n/).find((l) => /features/i.test(l)) || '';
  const packages = get('packages').split(/\r?\n/).map((l) => l.trim().replace(/^package:/, '')).filter((p) => /^[A-Za-z][\w]*(\.[\w]+)+$/.test(p));
  return {
    manufacturer: str('manufacturer'),
    model: str('model'),
    soc: { manufacturer: str('socManufacturer'), model: str('socModel'), platform: str('platform'), hardware: str('hardware') },
    abis,
    arm64: abis.includes('arm64-v8a'),
    sdk,
    release: str('release'),
    ramMB: mem ? Math.round(parseInt(mem[1], 10) / 1024) : null,
    gpu: parseGpu(get('gles')),
    vulkan: vk,
    // "atomics" (LSE) is the ARMv8.1 marker; null when /proc/cpuinfo did not list features
    armv81: feat ? /\batomics\b/.test(feat) : null,
    storage: parseDf(get('df')),
    packages,
  };
}

module.exports = {
  parseDevices,
  deviceInfoCommand,
  parseDeviceInfo,
  parseBattery,
  parseAppList,
  parsePackageList,
  prettyNameFromPackage,
  parseNotifications,
  parseMediaSessions,
  parseWlanIp,
  parseMdnsServices,
  parseScrcpyVersion,
  parsePlayStoreIcon,
  deviceCapsCommand,
  uhidCheckCommand,
  parseUhidCheck,
  parseDeviceCaps,
  decodeVulkanVersion,
  parseGpu,
  parseDf,
};
