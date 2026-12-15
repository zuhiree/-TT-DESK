// TT Desk Gaming T06 — Performance Center page of the Gaming Center: what the Android device reports about its heat,
// battery, CPU, memory and GPU while you play and stream, read every 2 seconds while the page is open, plus the frame
// rate TT Desk receives for each game window. Only values the device exposes are shown; nothing is estimated.
import { state, on } from '../store.js';
import { t } from '../i18n.js';
import { icon, escapeHtml } from '../icons.js';
import { dd } from '../bridge.js';
import { windowManager } from '../controller.js';

const POLL_MS = 2000;
const HISTORY = 90; // 3 minutes of readings

const st = { body: null, ctx: null, timer: 0, busy: false, last: null, error: null, hist: { cpu: [], heat: [], battery: [] }, serial: null, offs: [] };

const STATUS_KEYS = ['gPerfStNone', 'gPerfStLight', 'gPerfStModerate', 'gPerfStSevere', 'gPerfStCritical', 'gPerfStEmergency', 'gPerfStShutdown'];
const TYPE_KEYS = { cpu: 'gPerfTCpu', gpu: 'gPerfTGpu', battery: 'gPerfTBattery', skin: 'gPerfTSkin', 'usb-port': 'gPerfTUsb', npu: 'gPerfTNpu', soc: 'gPerfTSoc', modem: 'gPerfTModem', display: 'gPerfTDisplay', camera: 'gPerfTCamera', wifi: 'gPerfTWifi', ambient: 'gPerfTAmbient' };

// ctx: { header(title, sub, extra), isActive() }
export function mountPerf(body, ctx) {
  stopPerf();
  st.body = body;
  st.ctx = ctx;
  body.innerHTML = `${ctx.header(t('gNavPerformance'), t('gPerfSub'))}
    <div class="g-perf-warn"></div>
    <div class="g-perf-grid"></div>
    <p class="g-legal">${icon('info', 13)} ${escapeHtml(t('gPerfSource'))}</p>`;
  st.offs = [on('device-selected', restart), on('device-deselected', restart), on('windows-changed', renderWindows)];
  restart();
}

export function stopPerf() {
  clearTimeout(st.timer);
  st.timer = 0;
  st.body = null;
  st.offs.forEach((off) => off());
  st.offs = [];
}

function restart() {
  if (st.serial !== state.serial) {
    st.serial = state.serial;
    st.last = null;
    st.error = null;
    st.hist = { cpu: [], heat: [], battery: [] };
  }
  clearTimeout(st.timer);
  render();
  poll();
}

async function poll() {
  if (!st.body || !st.ctx.isActive()) return;
  if (state.serial && !st.busy) {
    st.busy = true;
    try {
      const p = await dd.invoke('perf:read', state.serial);
      st.last = p;
      st.error = null;
      push(st.hist.cpu, p.cpu.loadPct);
      push(st.hist.heat, hottest(p));
      push(st.hist.battery, p.battery.tempC);
    } catch (e) {
      st.error = e.message;
    }
    st.busy = false;
    render();
  }
  st.timer = setTimeout(poll, POLL_MS);
}

function push(arr, v) {
  arr.push(v == null ? null : v);
  if (arr.length > HISTORY) arr.shift();
}

function hottest(p) {
  const temps = (p.thermal && p.thermal.temps) || [];
  return temps.length ? Math.max(...temps.map((x) => x.valueC)) : null;
}

// a small line chart of the last readings
function spark(values, { min = 0, max = 100, unit = '' } = {}) {
  const pts = values.map((v, i) => (v == null ? null : [i, v])).filter(Boolean);
  if (pts.length < 2) return '';
  const lo = Math.min(min, ...pts.map((p) => p[1]));
  const hi = Math.max(max, ...pts.map((p) => p[1]));
  const W = 200;
  const H = 36;
  const x = (i) => (i / Math.max(1, values.length - 1)) * W; // spread over the readings so far (up to 3 minutes)
  const y = (v) => H - 2 - ((v - lo) / (hi - lo || 1)) * (H - 4);
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ');
  return `<svg class="g-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="${escapeHtml(t('gPerfHistory', `${pts[pts.length - 1][1]}${unit}`))}"><path d="${d}"/></svg>`;
}

const bar = (pct, cls = '') => `<div class="g-st-bar g-perf-bar ${cls}"><i style="width:${Math.max(0, Math.min(100, pct || 0))}%"></i></div>`;
// battery: TT Desk's guidance (40 / 45 °C); other sensors: the phone's own status for that sensor (HAL severity)
const tempCls = (c) => (c == null ? '' : c >= 45 ? 'hot' : c >= 40 ? 'warm' : '');
const sensorCls = (x) => (x.type === 'battery' ? tempCls(x.valueC) : x.status >= 3 ? 'hot' : x.status >= 1 ? 'warm' : '');

function render() {
  if (!st.body) return;
  const grid = st.body.querySelector('.g-perf-grid');
  const warn = st.body.querySelector('.g-perf-warn');
  if (!state.serial) {
    warn.innerHTML = '';
    grid.innerHTML = `<div class="g-card-box g-st-card">${icon('phone', 18)}<div><b>${escapeHtml(t('gNoDevice'))}</b><span>${escapeHtml(t('gPerfConnect'))}</span></div></div>`;
    return;
  }
  const p = st.last;
  if (!p) {
    warn.innerHTML = st.error ? `<div class="g-note">${escapeHtml(t('gPerfFailed', st.error))}</div>` : '';
    grid.innerHTML = `<p class="g-muted">${escapeHtml(t('gPerfReading'))}</p>`;
    return;
  }
  warn.innerHTML = [
    st.error ? `<div class="g-note">${escapeHtml(t('gPerfFailed', st.error))}</div>` : '',
    ...p.warnings.map((w) => `<div class="g-perf-w g-perf-w-${w.level}">${icon(w.level === 'bad' ? 'bolt' : 'info', 15)}<span>${escapeHtml(warningText(w))}</span></div>`),
  ].join('');
  grid.innerHTML = [heatCard(p), batteryCard(p), cpuCard(p), memoryCard(p), gpuCard(p), `<div class="g-card-box g-perf-card g-perf-windows"></div>`].join('');
  renderWindows();
}

// "Severe — slowing down: …" -> ["Severe", "slowing down: …"]
function statusParts(status) {
  const s = t(STATUS_KEYS[status] || 'gPerfStNone');
  const i = s.indexOf(' — ');
  return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 3)];
}

function warningText(w) {
  const k = { 'thermal-severe': 'gPerfWSevere', 'thermal-throttling': 'gPerfWThrottling', 'battery-hot': 'gPerfWBatteryHot', 'battery-warm': 'gPerfWBatteryWarm', 'cpu-capped': 'gPerfWCapped', 'memory-low': 'gPerfWMemory', 'battery-low': 'gPerfWBatteryLow' }[w.id];
  const statusText = typeof w.value === 'string' ? statusParts(['none', 'light', 'moderate', 'severe', 'critical', 'emergency', 'shutdown'].indexOf(w.value))[0] : w.value;
  return k ? t(k, statusText) : w.id;
}

function heatCard(p) {
  const th = p.thermal || {};
  const [short, meaning] = th.status == null ? ['', ''] : statusParts(th.status);
  const status = th.status == null ? `<span class="g-muted">${escapeHtml(t('gPerfNoStatus'))}</span>`
    : `<span class="g-perf-chip g-perf-chip-${th.status >= 3 ? 'bad' : th.status >= 1 ? 'warn' : 'ok'}">${escapeHtml(short)}</span>`;
  const temps = [...(th.temps || [])].sort((a, b) => b.valueC - a.valueC).slice(0, 8);
  const rows = temps.length
    ? `<ul class="g-perf-list">${temps.map((x) => `<li><span>${escapeHtml(x.name)}<small>${escapeHtml(TYPE_KEYS[x.type] ? t(TYPE_KEYS[x.type]) : x.type)}</small></span><b class="${sensorCls(x)}">${x.valueC.toFixed(1)} °C</b></li>`).join('')}</ul>`
    : `<p class="g-muted g-small">${escapeHtml(t('gPerfNoTemps'))}</p>`;
  return `<div class="g-card-box g-perf-card"><h4>${icon('gauge', 14)}${escapeHtml(t('gPerfHeat'))}</h4>
    <div class="g-perf-row"><span>${escapeHtml(t('gPerfAndroidSays'))}</span>${status}</div>
    ${meaning ? `<p class="g-muted g-small g-perf-meaning">${escapeHtml(meaning)}</p>` : ''}
    ${rows}${spark(st.hist.heat, { min: 25, max: 50, unit: ' °C' })}</div>`;
}

function batteryCard(p) {
  const b = p.battery || {};
  const mode = b.charging ? t('gPerfCharging') : b.full ? t('gPerfFull') : t('gPerfOnBattery');
  return `<div class="g-card-box g-perf-card"><h4>${icon('battery', 14)}${escapeHtml(t('gPerfBattery'))}</h4>
    <div class="g-perf-big">${b.level == null ? '—' : `${b.level}%`}<small>${escapeHtml(mode)}</small></div>
    ${bar(b.level, b.level != null && b.level <= 15 ? 'low' : '')}
    <div class="g-perf-row"><span>${escapeHtml(t('gPerfTemp'))}</span><b class="${tempCls(b.tempC)}">${b.tempC == null ? '—' : `${b.tempC.toFixed(1)} °C`}</b></div>
    ${b.voltageMV ? `<div class="g-perf-row"><span>${escapeHtml(t('gPerfVoltage'))}</span><b>${(b.voltageMV / 1000).toFixed(2)} V</b></div>` : ''}
    ${spark(st.hist.battery, { min: 25, max: 45, unit: ' °C' })}</div>`;
}

function cpuCard(p) {
  const c = p.cpu || {};
  const load = !c.readable ? `<span class="g-muted g-small">${escapeHtml(t('gPerfCpuUnreadable'))}</span>` : c.loadPct == null ? `<span class="g-muted g-small">${escapeHtml(t('gPerfMeasuring'))}</span>` : `${c.loadPct}%`;
  const cores = (c.cores || []).map((k) => {
    if (!k.online) return `<li class="off"><span>CPU ${k.id}</span><small>${escapeHtml(t('gPerfCoreOff'))}</small></li>`;
    const capped = k.capMHz && k.maxMHz && k.capMHz < k.maxMHz * 0.95;
    return `<li><span>CPU ${k.id}</span>${bar(k.loadPct, 'thin')}<small>${k.curMHz ? `${k.curMHz} MHz` : '—'}${k.maxMHz ? ` / ${k.maxMHz}` : ''}${capped ? ` · <em>${escapeHtml(t('gPerfCappedAt', k.capMHz))}</em>` : ''}</small></li>`;
  }).join('');
  return `<div class="g-card-box g-perf-card"><h4>${icon('sparkle', 14)}${escapeHtml(t('gPerfCpu'))}</h4>
    <div class="g-perf-big">${load}</div>${spark(st.hist.cpu, { unit: '%' })}
    ${cores ? `<ul class="g-perf-cores">${cores}</ul>` : ''}</div>`;
}

function memoryCard(p) {
  const m = p.memory;
  if (!m) return `<div class="g-card-box g-perf-card"><h4>${icon('drive', 14)}${escapeHtml(t('gPerfMemory'))}</h4><p class="g-muted g-small">${escapeHtml(t('gPerfUnreadable'))}</p></div>`;
  const used = m.availableMB == null ? null : m.totalMB - m.availableMB;
  const gb = (mb) => (mb / 1024).toFixed(1);
  return `<div class="g-card-box g-perf-card"><h4>${icon('drive', 14)}${escapeHtml(t('gPerfMemory'))}</h4>
    <div class="g-perf-big">${used == null ? '—' : `${gb(used)} GB`}<small>${escapeHtml(t('gPerfOfTotal', gb(m.totalMB)))}</small></div>
    ${used == null ? '' : bar((used / m.totalMB) * 100)}
    ${m.availableMB == null ? '' : `<div class="g-perf-row"><span>${escapeHtml(t('gPerfAvailable'))}</span><b>${gb(m.availableMB)} GB</b></div>`}</div>`;
}

function gpuCard(p) {
  const g = p.gpu;
  return `<div class="g-card-box g-perf-card"><h4>${icon('screen', 14)}${escapeHtml(t('gPerfGpu'))}</h4>
    ${g ? `<div class="g-perf-big">${g.loadPct}%</div>${bar(g.loadPct)}` : `<p class="g-muted g-small">${escapeHtml(t('gPerfGpuUnreadable'))}</p>`}</div>`;
}

// frames per second TT Desk receives for each open window (the phone sends a frame when the picture changes)
function renderWindows() {
  const host = st.body && st.body.querySelector('.g-perf-windows');
  if (!host) return;
  const wm = windowManager();
  const wins = wm ? wm.windows.filter((w) => w.kind === 'stream' && !w.closed && w.view) : [];
  host.innerHTML = `<h4>${icon('gamepad', 14)}${escapeHtml(t('gPerfWindows'))}</h4>
    ${wins.length ? `<ul class="g-perf-list">${wins.map((w) => `<li><span>${escapeHtml(w.view.name || w.title || '')}${state.live && state.live.sessionId === w.view.id && ['connecting', 'live', 'reconnecting'].includes(state.live.status) ? ' <i class="g-perf-live">LIVE</i>' : ''}</span><b>${w.view.fpsNow == null ? '—' : `${w.view.fpsNow} fps`}</b></li>`).join('')}</ul>
      <p class="g-muted g-small">${escapeHtml(t('gPerfFpsNote', state.settings.maxFps || 60))}</p>`
      : `<p class="g-muted g-small">${escapeHtml(t('gPerfNoWindows'))}</p>`}`;
}
