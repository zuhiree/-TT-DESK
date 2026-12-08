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

// ------------------------------------------------------------------ power (battery panel)
// Only documented Android settings and shell commands, with fixed values:
//   battery saver   settings put global low_power 0|1   (developer.android.com/topic/performance/power/test-power)
//   screen timeout  settings put system screen_off_timeout <ms>   (Settings.System.SCREEN_OFF_TIMEOUT)
//   stay on         svc power stayon true|false          (Settings.Global.STAY_ON_WHILE_PLUGGED_IN)
//   game mode       cmd game mode standard|performance|battery <pkg>   (Game Mode API, Android 12+)
const SCREEN_TIMEOUTS = [15000, 30000, 60000, 120000, 300000, 600000, 1800000];
const GAME_MODES = ['standard', 'performance', 'battery'];
const POWER_PKG_RE = /^[A-Za-z][\w]*(\.[\w]+)+$/;

function powerStateCommand() {
  return ['settings get global low_power', `echo ${SEP}`, 'settings get system screen_off_timeout', `echo ${SEP}`, 'settings get global stay_on_while_plugged_in'].join('; ');
}

function parsePowerState(stdout) {
  const parts = String(stdout).split(SEP).map((x) => x.trim());
  const n = (v) => (/^-?\d+$/.test(v || '') ? parseInt(v, 10) : null);
  const lp = n(parts[0]);
  const stay = n(parts[2]);
  return { saver: lp === 1, timeoutMs: n(parts[1]), stayOn: stay !== null && stay > 0 };
}

// Turns a validated change into shell commands; anything unexpected is refused, never passed through
function powerCommands(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('invalid power setting');
  const cmds = [];
  for (const k of Object.keys(patch)) if (!['saver', 'timeoutMs', 'stayOn', 'game'].includes(k)) throw new Error('invalid power setting');
  if ('saver' in patch) {
    if (typeof patch.saver !== 'boolean') throw new Error('invalid power setting');
    cmds.push(`settings put global low_power ${patch.saver ? 1 : 0}`);
  }
  if ('timeoutMs' in patch) {
    // the list offered in the panel, or the phone's own earlier value when gaming mode puts it back
    const v = patch.timeoutMs;
    if (!Number.isInteger(v) || v < 5000 || v > 2147483647) throw new Error('invalid screen timeout');
    cmds.push(`settings put system screen_off_timeout ${patch.timeoutMs}`);
  }
  if ('stayOn' in patch) {
    if (typeof patch.stayOn !== 'boolean') throw new Error('invalid power setting');
    cmds.push(`svc power stayon ${patch.stayOn ? 'true' : 'false'}`);
  }
  if ('game' in patch) {
    const g = patch.game;
    if (!g || !GAME_MODES.includes(g.mode) || !POWER_PKG_RE.test(String(g.pkg)) || String(g.pkg).length > 200) throw new Error('invalid game mode');
    cmds.push(`cmd game mode ${g.mode} ${g.pkg}`);
  }
  return cmds;
}

// `cmd game` prints nothing on success; anything that reads like an error means the phone or the game
// does not take Android game modes
function gameModeResult(stdout) {
  const s = String(stdout || '').trim();
  if (!s) return { ok: true, message: '' };
  const bad = /(error|exception|unknown|not supported|unsupported|can't find|cannot|invalid|failed|not a game|permission)/i.test(s);
  return { ok: !bad, message: s.split('\n')[0].slice(0, 200) };
}

// `cmd game list-modes <pkg>`: "<pkg> current mode: performance, available game modes: [standard, performance]"
// (older Android prints only "has available game modes: [...]")
const GAME_MODE_NUM = { 1: 'standard', 2: 'performance', 3: 'battery', 4: 'custom' };
function parseGameModes(stdout) {
  const s = String(stdout || '');
  const name = (v) => {
    const x = String(v).trim().toLowerCase();
    return GAME_MODE_NUM[x] || x;
  };
  const cur = s.match(/current mode:\s*([A-Za-z0-9_]+)/i);
  const av = s.match(/available game modes:\s*\[([^\]]*)\]/i);
  return {
    current: cur ? name(cur[1]) : null,
    available: av ? av[1].split(',').map(name).filter(Boolean) : null,
  };
}

module.exports = {
  SCREEN_TIMEOUTS,
  parseGameModes,
  GAME_MODES,
  powerStateCommand,
  parsePowerState,
  powerCommands,
  gameModeResult,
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
};
