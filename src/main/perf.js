'use strict';
// TT Desk Gaming T06 — Performance Center: what the Android device reports about its heat, battery, CPU and memory,
// read over adb in one shell command. Only values the device actually exposes are shown; nothing is estimated.
// Thermal status and sensor types follow Android's thermal HAL (ThrottlingSeverity, TemperatureType); the
// "Thermal Status:" and "Temperature{...}" lines come from `dumpsys thermalservice` (ThermalManagerService).
const { parseBattery } = require('./parsers');

const SEP = '@@TTPERF@@';
const GPU_FILES = ['/sys/class/kgsl/kgsl-3d0/gpu_busy_percentage']; // Adreno ("NN %"); other GPUs: not read

function perfCommand() {
  return [
    `echo ${SEP}bat`, 'dumpsys battery 2>/dev/null',
    `echo ${SEP}thermal`, "dumpsys thermalservice 2>/dev/null | sed -n '1,/Current cooling devices/p' | head -n 200",
    `echo ${SEP}stat`, 'head -n 33 /proc/stat 2>/dev/null',
    `echo ${SEP}mem`, 'head -n 6 /proc/meminfo 2>/dev/null',
    `echo ${SEP}freq`,
    'for c in /sys/devices/system/cpu/cpu[0-9]*; do echo "${c##*/} $(cat $c/online 2>/dev/null) $(cat $c/cpufreq/scaling_cur_freq 2>/dev/null) $(cat $c/cpufreq/scaling_max_freq 2>/dev/null) $(cat $c/cpufreq/cpuinfo_max_freq 2>/dev/null)"; done',
    `echo ${SEP}gpu`, `for f in ${GPU_FILES.join(' ')}; do [ -r "$f" ] && echo "$f $(cat "$f" 2>/dev/null)"; done`,
    `echo ${SEP}end`,
  ].join('; ');
}

// ThrottlingSeverity (hardware/interfaces/thermal/aidl): NONE=0 … SHUTDOWN=6
const THERMAL_STATUS = ['none', 'light', 'moderate', 'severe', 'critical', 'emergency', 'shutdown'];
// TemperatureType (hardware/interfaces/thermal/aidl)
const TEMP_TYPES = { '-1': 'unknown', 0: 'cpu', 1: 'gpu', 2: 'battery', 3: 'skin', 4: 'usb-port', 5: 'power-amplifier', 6: 'bcl-voltage', 7: 'bcl-current', 8: 'bcl-percentage',
  9: 'npu', 10: 'tpu', 11: 'display', 12: 'modem', 13: 'soc', 14: 'wifi', 15: 'camera', 16: 'flashlight', 17: 'speaker', 18: 'ambient', 19: 'pogo' };
// readings that are not temperatures in °C (battery-current-limiter voltage, current, percentage)
const NOT_CELSIUS = new Set([6, 7, 8]);

function sections(out) {
  const map = {};
  const parts = String(out).split(SEP);
  for (const p of parts.slice(1)) {
    const nl = p.indexOf('\n');
    const name = (nl < 0 ? p : p.slice(0, nl)).trim();
    map[name] = nl < 0 ? '' : p.slice(nl + 1);
  }
  return map;
}

function parseThermal(text) {
  const s = String(text || '');
  const m = /^\s*Thermal Status:\s*(-?\d+)/m.exec(s);
  const status = m ? parseInt(m[1], 10) : null;
  // prefer the HAL's current readings; fall back to the cached ones
  const halAt = s.indexOf('Current temperatures from HAL:');
  const block = halAt >= 0 ? s.slice(halAt) : s;
  const temps = [];
  const seen = new Set();
  for (const t of block.matchAll(/Temperature\{mValue=([-\d.eE]+|NaN), mType=(-?\d+), mName=([^,}]*), mStatus=(-?\d+)\}/g)) {
    const value = parseFloat(t[1]);
    const type = parseInt(t[2], 10);
    if (!Number.isFinite(value) || NOT_CELSIUS.has(type) || value < -40 || value > 150) continue;
    const name = t[3].trim();
    if (seen.has(`${type}|${name}`)) continue;
    seen.add(`${type}|${name}`);
    temps.push({ name, type: TEMP_TYPES[type] || 'other', valueC: Math.round(value * 10) / 10, status: parseInt(t[4], 10) });
  }
  return {
    status: status !== null && status >= 0 && status <= 6 ? status : null,
    statusName: status !== null && status >= 0 && status <= 6 ? THERMAL_STATUS[status] : null,
    temps,
  };
}

// "cpu  user nice system idle iowait irq softirq steal …" -> { all: {busy,total}, cores: {cpu0: …} }
function parseStat(text) {
  const out = { all: null, cores: {} };
  for (const line of String(text || '').split('\n')) {
    const m = /^(cpu\d*)\s+(.+)$/.exec(line.trim());
    if (!m) continue;
    const v = m[2].split(/\s+/).map((x) => parseInt(x, 10) || 0);
    const idle = (v[3] || 0) + (v[4] || 0);
    const total = v.slice(0, 8).reduce((a, b) => a + b, 0);
    const rec = { busy: total - idle, total };
    if (m[1] === 'cpu') out.all = rec;
    else out.cores[m[1]] = rec;
  }
  return out;
}

const usage = (now, prev) => {
  if (!now || !prev) return null;
  const dt = now.total - prev.total;
  if (dt <= 0) return null;
  return Math.max(0, Math.min(100, Math.round(((now.busy - prev.busy) / dt) * 100)));
};

function parseMem(text) {
  const kb = (k) => {
    const m = new RegExp(`^${k}:\\s+(\\d+)\\s*kB`, 'm').exec(String(text || ''));
    return m ? parseInt(m[1], 10) : null;
  };
  const total = kb('MemTotal');
  const avail = kb('MemAvailable');
  return total ? { totalMB: Math.round(total / 1024), availableMB: avail === null ? null : Math.round(avail / 1024) } : null;
}

// "cpu0 1 1804000 2000000 2000000" (online, current, allowed max, hardware max; kHz)
function parseFreq(text) {
  const cores = [];
  for (const line of String(text || '').split('\n')) {
    const p = line.trim().split(/\s+/);
    if (!/^cpu\d+$/.test(p[0] || '')) continue;
    const n = (x) => (/^\d+$/.test(x || '') ? parseInt(x, 10) : null);
    const vals = p.slice(1).map(n);
    // cpu0 usually has no "online" file (three numbers); an offline core has no frequency files (one number)
    const [online, cur, cap, max] = vals.length >= 4 ? vals : vals.length === 3 ? [1, ...vals] : vals.length === 1 ? [vals[0], null, null, null] : [1, null, null, null];
    cores.push({ id: parseInt(p[0].slice(3), 10), online: online !== 0, curMHz: cur ? Math.round(cur / 1000) : null, capMHz: cap ? Math.round(cap / 1000) : null, maxMHz: max ? Math.round(max / 1000) : null });
  }
  return cores.sort((a, b) => a.id - b.id);
}

function parseGpu(text) {
  for (const line of String(text || '').split('\n')) {
    const m = /^(\S+)\s+(\d+)\s*%?\s*$/.exec(line.trim());
    if (m && GPU_FILES.includes(m[1])) {
      const v = parseInt(m[2], 10);
      if (v >= 0 && v <= 100) return { loadPct: v, source: 'adreno' };
    }
  }
  return null;
}

function parseBatteryDetail(text) {
  const b = parseBattery(text);
  const num = (k) => {
    const m = new RegExp(`^\\s*${k}:\\s*(-?\\d+)`, 'm').exec(String(text || ''));
    return m ? parseInt(m[1], 10) : null;
  };
  const t = num('temperature'); // tenths of °C
  const v = num('voltage'); // mV
  return { ...b, tempC: t === null ? null : Math.round(t) / 10, voltageMV: v };
}

// Everything from one command run. `prev` is the previous result (for CPU load between two readings).
function parsePerf(out, prev = null, at = Date.now()) {
  const s = sections(out);
  if (!('end' in s)) throw new Error('perf-incomplete');
  const stat = parseStat(s.stat);
  const freq = parseFreq(s.freq);
  const pstat = prev && prev.raw ? prev.raw.stat : null;
  const cores = freq.map((c) => ({ ...c, loadPct: pstat ? usage(stat.cores[`cpu${c.id}`], pstat.cores[`cpu${c.id}`]) : null }));
  const capped = cores.filter((c) => c.online && c.capMHz && c.maxMHz && c.capMHz < c.maxMHz * 0.95);
  return {
    at,
    battery: parseBatteryDetail(s.bat),
    thermal: parseThermal(s.thermal),
    cpu: {
      loadPct: pstat ? usage(stat.all, pstat.all) : null,
      cores,
      // a lower allowed maximum than the hardware maximum: the phone is holding its CPU back (heat or power mode)
      capped: capped.length ? capped.map((c) => ({ id: c.id, capMHz: c.capMHz, maxMHz: c.maxMHz })) : [],
      readable: !!stat.all,
    },
    memory: parseMem(s.mem),
    gpu: parseGpu(s.gpu),
    raw: { stat },
  };
}

// TT Desk's own advice thresholds (not Android's): the phone's own thermal status always comes first
function warnings(p) {
  const w = [];
  if (!p) return w;
  const st = p.thermal && p.thermal.status;
  if (st !== null && st >= 3) w.push({ level: 'bad', id: 'thermal-severe', value: p.thermal.statusName });
  else if (st !== null && st >= 1) w.push({ level: 'warn', id: 'thermal-throttling', value: p.thermal.statusName });
  const bt = p.battery && p.battery.tempC;
  if (bt !== null && bt !== undefined && bt >= 45) w.push({ level: 'bad', id: 'battery-hot', value: bt });
  else if (bt !== null && bt !== undefined && bt >= 40) w.push({ level: 'warn', id: 'battery-warm', value: bt });
  if (p.cpu && p.cpu.capped.length) w.push({ level: 'warn', id: 'cpu-capped', value: Math.min(...p.cpu.capped.map((c) => Math.round((c.capMHz / c.maxMHz) * 100))) });
  if (p.memory && p.memory.availableMB !== null && p.memory.availableMB < Math.min(800, p.memory.totalMB * 0.1)) w.push({ level: 'warn', id: 'memory-low', value: p.memory.availableMB });
  if (p.battery && p.battery.level !== null && p.battery.level <= 15 && !p.battery.charging) w.push({ level: 'warn', id: 'battery-low', value: p.battery.level });
  return w;
}

module.exports = { perfCommand, parsePerf, parseThermal, parseStat, parseFreq, parseMem, parseGpu, warnings, THERMAL_STATUS, SEP };
