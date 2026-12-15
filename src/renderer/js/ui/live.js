// TT Desk Gaming T07b/T08a — TT Live Studio page of the Gaming Center.
// T07b: stream keys saved encrypted by the operating system. The page can add, replace and delete keys; it never
// receives a saved server URL or key back from the main process (only platform, name, server host and dates).
// T08a: Go live — one game window to one saved destination, only after a passing pre-flight check.
import { t } from '../i18n.js';
import { icon, escapeHtml } from '../icons.js';
import { dd } from '../bridge.js';
import { on, state } from '../store.js';
import { toast } from './toast.js';
import { liveWindows, applyLiveState, liveWindowView } from '../controller.js';
import * as OV from '../gaming/overlay-image.js';

const PLATFORMS = [
  ['youtube', 'YouTube'],
  ['twitch', 'Twitch'],
  ['kick', 'Kick'],
  ['facebook', 'Facebook'],
  ['custom', null], // label from gKeysCustom
];

const st = { body: null, ctx: null, status: null, list: [], form: null, confirm: null, busy: false, error: null };
// going live (T08a)
const gl = { keyId: '', sessionId: '', tool: undefined, check: null, checking: false, confirm: false, live: null, log: null, showLog: false, timer: 0, offs: [] };

const platformName = (id) => {
  const p = PLATFORMS.find(([k]) => k === id);
  return p ? p[1] || t('gKeysCustom') : id;
};

function storeName(store) {
  if (store === 'keychain') return t('gKeysStoreKeychain');
  if (store === 'dpapi') return t('gKeysStoreDpapi');
  if (store === 'gnome_libsecret') return t('gKeysStoreGnome');
  if (/^kwallet/.test(store || '')) return t('gKeysStoreKwallet');
  return t('gKeysStoreOther');
}

function errorText(msg) {
  const m = String(msg || '');
  if (m.startsWith('not-secure')) return `${t('gKeysInsecure')} ${reasonText(m.split(':')[1])}`;
  if (m === 'bad-server') return t('gKeysErrServer');
  if (m === 'bad-key') return t('gKeysErrKey');
  if (m === 'bad-label') return t('gKeysErrName');
  if (m === 'too-many') return t('gKeysErrTooMany');
  if (m === 'not-found') return t('gKeysErrNotFound');
  if (m === 'unreadable') return t('gKeysErrUnreadable');
  return t('gKeysErrFailed', m.slice(0, 80));
}

function reasonText(reason) {
  if (reason === 'no-keyring') return t('gKeysNoKeyring');
  if (reason === 'not-ready') return t('gKeysNotReady');
  return t('gKeysUnavailable');
}

const fmtDate = (iso) => {
  try {
    return new Date(iso).toLocaleDateString(document.documentElement.lang || undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
};

// ctx: { header(title, sub, extra) }
export function mountLive(body, ctx) {
  st.body = body;
  st.ctx = ctx;
  st.form = null;
  st.confirm = null;
  st.error = null;
  body.innerHTML = `${ctx.header(t('gNavLive'), t('gLiveSub'))}
    <h3 class="g-st-h">${icon('broadcast', 16)}${escapeHtml(t('gGoLive'))}</h3>
    <div class="g-golive"></div>
    <h3 class="g-st-h">${icon('lock', 16)}${escapeHtml(t('gKeysTitle'))}</h3>
    <div class="g-keys-status"></div>
    <div class="g-keys-list"></div>
    <div class="g-keys-form-host"></div>
    <p class="g-legal">${icon('lock', 13)} ${escapeHtml(t('gKeysNeverShown'))}</p>
    <p class="g-legal">${icon('lock', 13)} ${escapeHtml(t('gLiveKeyNote'))}</p>`;
  gl.offs.forEach((off) => off());
  gl.offs = [
    dd.on('live:event', (s) => {
      gl.live = s;
      if (s && ['ended', 'failed'].includes(s.status)) loadLog();
      renderGoLive();
    }),
    on('windows-changed', renderGoLive),
  ];
  clearInterval(gl.timer);
  gl.timer = setInterval(() => {
    if (st.body && gl.live && ['live', 'reconnecting'].includes(gl.live.status)) renderLiveClock();
    drawPreview();
  }, 1000);
  dd.invoke('live:status').then((s) => {
    gl.live = s;
    applyLiveState(s);
    renderGoLive();
  }).catch(() => {});
  dd.invoke('live:tool').then((tool) => {
    gl.tool = tool;
    renderGoLive();
  }).catch(() => {
    gl.tool = null;
    renderGoLive();
  });
  load();
}

export function stopLive() {
  st.body = null;
  clearInterval(gl.timer);
  gl.offs.forEach((off) => off());
  gl.offs = [];
}

// ------------------------------------------------------------------ Go live (T08a)

const fmtClock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
};
const fmtRate = (kbps) => (kbps >= 1000 ? `${(kbps / 1000).toFixed(1)} Mbps` : `${kbps || 0} kbps`);
const REASON_KEYS = {
  'key-missing': 'gLrKeyMissing', 'key-unreadable': 'gLrKeyUnreadable', 'window-missing': 'gLrWindowMissing', 'window-codec': 'gLrWindowCodec',
  'window-not-ready': 'gLrWindowNotReady', 'window-no-picture': 'gLrWindowNoPicture', 'tool-missing': 'gLrToolMissing', 'tool-incomplete': 'gLrToolIncomplete',
  'tool-no-protocol': 'gLrToolNoProtocol', 'server-refused': 'gLrServerRefused', 'server-timeout': 'gLrServerTimeout', 'server-unknown': 'gLrServerUnknown',
  'server-tls': 'gLrServerTls', 'server-unreachable': 'gLrServerUnreachable', 'bad-server': 'gLrBadServer', 'server-rejected': 'gLrServerRejected',
  'connection-lost': 'gLrConnectionLost', 'stream-failed': 'gLrStreamFailed', 'window-closed': 'gLrWindowClosed', 'app-closed': 'gLrAppClosed',
  'no-keyframe': 'gLrNoKeyframe', 'source-ended': 'gLrSourceEnded', busy: 'gLrBusy', 'check-needed': 'gLrCheckNeeded', 'connection-stalled': 'gLrStalled',
  'overlay-off': 'gLrOverlayOff',
};
// why the overlay is not on the stream (T09a)
const OVERLAY_WHY = {
  'overlay-no-encoder': 'gOvNoEncoder', 'overlay-no-filter': 'gOvNoFilter', 'overlay-bad-image': 'gOvBadImage', 'overlay-too-big': 'gOvBadImage',
  'overlay-no-file': 'gOvBadImage', 'overlay-too-slow': 'gOvTooSlow', 'overlay-failed': 'gOvFailed', 'check-needed': 'gOvCheckNeeded',
};
const ovWhy = (why) => t(OVERLAY_WHY[why] || 'gOvFailed');
function reasonLine(reason, info) {
  const k = REASON_KEYS[reason];
  if (!k) return reason || '';
  return t(k, info && (info.codec || (info.scheme || '').toUpperCase()));
}

function itemLine(it) {
  if (!it.ok) return reasonLine(it.reason, it.info);
  const i = it.info || {};
  if (it.id === 'destination') return t('gLiveOkDestination', platformName(i.platform), i.host || '');
  if (it.id === 'window') return t('gLiveOkWindow', i.keyframeInterval || 2);
  if (it.id === 'tool') return t('gLiveOkTool', i.version || '');
  if (it.id === 'overlay') return i.use ? t('gOvWillUse', encoderName(i.encoder), fmtRate(i.kbps)) : `${t('gOvWontUse')} ${ovWhy(i.why)}`;
  if (it.id === 'sound') {
    if (i.source === 'phone') return i.shared ? t('gLiveSoundShared') : t('gLiveSoundOwn');
    return i.why === 'sound-old-android' ? t('gLiveSoundOldAndroid') : t('gLiveSoundUnavailable');
  }
  return t('gLiveOkServer', i.host || '');
}

const activeLive = () => gl.live && ['connecting', 'live', 'reconnecting', 'stopping'].includes(gl.live.status);
const checkMatches = () => gl.check && gl.check.ok && gl.check.keyId === gl.keyId && gl.check.sessionId === gl.sessionId && Date.now() - gl.check.at < 110000;

function renderGoLive() {
  const host = st.body && st.body.querySelector('.g-golive');
  if (!host) return;
  if (activeLive()) {
    host.innerHTML = liveHtml();
    host.querySelector('.g-live-stop').onclick = () => dd.invoke('live:stop').catch((e) => toast(e.message, 'error'));
    renderLiveClock();
    return;
  }
  const keys = st.list || [];
  const wins = liveWindows();
  if (!keys.some((k) => k.id === gl.keyId)) gl.keyId = keys[0] ? keys[0].id : '';
  if (!wins.some((w) => w.sessionId === gl.sessionId)) gl.sessionId = wins[0] ? wins[0].sessionId : '';
  const tool = gl.tool;
  const toolLine = tool === undefined ? escapeHtml(t('gLiveChecking'))
    : tool && tool.ok ? `${icon('check', 14)} ${escapeHtml(t('gLiveToolFound', tool.version))}`
      : `<span class="g-live-bad">${escapeHtml(tool ? t('gLiveToolIncomplete', tool.version) : t('gLiveToolMissing'))}</span>`;
  const ended = gl.live && ['ended', 'failed'].includes(gl.live.status) ? endedHtml(gl.live) : '';
  const checklist = gl.check && gl.check.keyId === gl.keyId && gl.check.sessionId === gl.sessionId
    ? `<ul class="g-live-checks">${gl.check.items.map((it) => `<li data-item="${escapeHtml(it.id)}" class="${it.ok ? (it.info && (it.info.source === 'silent' || it.info.use === false) ? 'ok warn' : 'ok') : 'bad'}">${icon(it.ok ? 'check' : 'close', 14)}<b>${escapeHtml(t(`gLiveItem${it.id[0].toUpperCase()}${it.id.slice(1)}`))}</b><span>${escapeHtml(itemLine(it))}</span></li>`).join('')}</ul>`
    : `<p class="g-muted g-small">${escapeHtml(t('gLiveCheckFirst'))}</p>`;
  const keyName = (id) => {
    const k = keys.find((x) => x.id === id);
    return k ? entryName(k) : '';
  };
  const winName = (wins.find((w) => w.sessionId === gl.sessionId) || {}).name || '';
  const confirm = gl.confirm && checkMatches()
    ? `<div class="g-job-confirm g-live-confirm">${escapeHtml(t('gLiveConfirm', platformName((keys.find((k) => k.id === gl.keyId) || {}).platform), keyName(gl.keyId), winName))}
        <button class="btn btn-small btn-danger g-live-yes">${escapeHtml(t('gLiveConfirmYes'))}</button><button class="btn btn-small g-live-no">${escapeHtml(t('cancel'))}</button></div>`
    : '';
  host.innerHTML = `${ended}<div class="g-card-box g-live-card">
      <label>${escapeHtml(t('gLiveDest'))}${keys.length ? `<select class="g-live-key">${keys.map((k) => `<option value="${escapeHtml(k.id)}" ${k.id === gl.keyId ? 'selected' : ''}>${escapeHtml(entryName(k))} · ${escapeHtml(platformName(k.platform))}</option>`).join('')}</select>` : `<span class="g-muted g-small">${escapeHtml(t('gLiveNoKeys'))}</span>`}</label>
      <label>${escapeHtml(t('gLiveWindow'))}${wins.length ? `<select class="g-live-win">${wins.map((w) => `<option value="${escapeHtml(w.sessionId)}" ${w.sessionId === gl.sessionId ? 'selected' : ''}>${escapeHtml(w.name)}</option>`).join('')}</select>` : `<span class="g-muted g-small">${escapeHtml(t('gLiveNoWindows'))}</span>`}</label>
      <div class="g-live-tool"><b>${escapeHtml(t('gLiveTool'))}</b><span>${toolLine}</span>${tool && tool.ok ? '' : `<button class="btn btn-small g-live-choose">${escapeHtml(t('gLiveChooseTool'))}</button>`}</div>
      ${overlayHtml()}
      ${checklist}
      <div class="g-job-actions"><button class="btn btn-small g-live-check" ${gl.checking || !keys.length || !wins.length ? 'disabled' : ''}>${icon('check', 14)}${escapeHtml(gl.checking ? t('gLiveChecking') : t('gLiveCheck'))}</button>
        <button class="btn btn-small btn-danger g-live-go" ${checkMatches() && !gl.confirm ? '' : 'disabled'}>${icon('broadcast', 14)}${escapeHtml(t('gLiveStart'))}</button></div>
      ${confirm}
      <p class="g-muted g-small">${escapeHtml(t('gLiveNote'))}</p>
    </div>`;
  const keySel = host.querySelector('.g-live-key');
  if (keySel) keySel.onchange = () => {
    gl.keyId = keySel.value;
    gl.confirm = false;
    renderGoLive();
  };
  const winSel = host.querySelector('.g-live-win');
  if (winSel) winSel.onchange = () => {
    gl.sessionId = winSel.value;
    gl.confirm = false;
    renderGoLive();
  };
  const choose = host.querySelector('.g-live-choose');
  if (choose) choose.onclick = async () => {
    await dd.invoke('tools:choose', 'ffmpeg').catch(() => {});
    gl.tool = await dd.invoke('live:tool', true).catch(() => null);
    renderGoLive();
  };
  wireOverlay(host);
  host.querySelector('.g-live-check').onclick = runCheck;
  host.querySelector('.g-live-go').onclick = () => {
    gl.confirm = true;
    renderGoLive();
  };
  const yes = host.querySelector('.g-live-yes');
  if (yes) yes.onclick = goLive;
  const no = host.querySelector('.g-live-no');
  if (no) no.onclick = () => {
    gl.confirm = false;
    renderGoLive();
  };
  const det = host.querySelector('.g-live-details');
  if (det) det.onclick = () => {
    gl.showLog = !gl.showLog;
    renderGoLive();
  };
}

async function runCheck() {
  gl.checking = true;
  gl.confirm = false;
  renderGoLive();
  try {
    const r = await dd.invoke('live:check', gl.sessionId, gl.keyId, await overlayOpts());
    gl.check = { ...r, keyId: gl.keyId, sessionId: gl.sessionId, at: Date.now() };
    const toolItem = r.items.find((i) => i.id === 'tool');
    if (toolItem && toolItem.ok) gl.tool = gl.tool && gl.tool.ok ? gl.tool : { ok: true, version: toolItem.info.version };
  } catch (e) {
    toast(e.message, 'error');
  }
  gl.checking = false;
  renderGoLive();
}

async function goLive() {
  gl.confirm = false;
  try {
    gl.live = await dd.invoke('live:start', gl.sessionId, gl.keyId, await overlayOpts());
    gl.check = null;
    gl.log = null;
    gl.showLog = false;
    applyLiveState(gl.live);
  } catch (e) {
    toast(t('gLiveFailed', reasonLine(e.message)), 'error', 5000);
    gl.check = null;
  }
  renderGoLive();
}

async function loadLog() {
  gl.log = await dd.invoke('live:log').catch(() => []);
  renderGoLive();
}

function liveHtml() {
  const l = gl.live;
  const key = (st.list || []).find((k) => k.id === l.keyId);
  const win = liveWindows().find((w) => w.sessionId === l.sessionId);
  const label = l.status === 'live' ? t('gLiveOn') : l.status === 'stopping' ? t('gLiveStopping') : l.status === 'reconnecting' ? t('gLiveReconnecting') : t('gLiveConnecting');
  const rc = l.status === 'reconnecting' && l.reconnect
    ? `<div class="g-small g-live-rc">${escapeHtml(t('gLiveRcLine', reasonLine(l.reconnect.reason), l.reconnect.attempt, l.reconnect.of))} <b class="g-live-off"></b></div>`
    : l.reconnects ? `<div class="g-small g-muted">${escapeHtml(t('gLiveRcDone', l.reconnects, fmtClock(l.offlineMs)))}</div>` : '';
  return `<div class="g-card-box g-live-on g-live-${escapeHtml(l.status)}">
      <div class="g-live-head"><span class="g-live-badge">${l.status === 'live' ? '<i></i>' : ''}${escapeHtml(label)}</span><b class="g-live-clock"></b></div>
      <div class="g-small">${escapeHtml(key ? entryName(key) : platformName(l.platform))} · ${escapeHtml(platformName(l.platform))} · ${escapeHtml(l.host || '')}${win ? ` · ${escapeHtml(win.name)}` : ''}</div>
      ${rc}
      <div class="g-small g-live-stats">${escapeHtml(t('gLiveStats', fmtRate(l.bitrateKbps), (l.frames || 0).toLocaleString(), (l.droppedFrames || 0).toLocaleString()))}</div>
      ${soundHtml(l.sound)}
      ${liveOverlayHtml(l.overlay)}
      <div class="g-job-actions"><button class="btn btn-small btn-danger g-live-stop" ${l.status === 'stopping' ? 'disabled' : ''}>${icon('close', 14)}${escapeHtml(t('gLiveStop'))}</button></div>
    </div>`;
}

const SOUND_WHY = { 'sound-starting': 'gLiveSoundStarting', 'sound-gap': 'gLiveSoundGap', 'sound-closed': 'gLiveSoundClosed', 'sound-unavailable': 'gLiveSoundCannot' };

// The sound line while live: where it comes from, and a level meter (-60 dB .. 0 dB)
function soundHtml(sound) {
  const s = sound || {};
  const phone = s.source === 'phone';
  const why = !phone && s.why && SOUND_WHY[s.why] ? ` — ${t(SOUND_WHY[s.why])}` : '';
  const pct = s.levelDb == null ? 0 : Math.max(0, Math.min(100, Math.round(((s.levelDb + 60) / 60) * 100)));
  return `<div class="g-small g-live-sound ${phone ? 'phone' : 'silent'}"><b>${escapeHtml(t('gLiveSound'))}</b><span>${escapeHtml(phone ? t('gLiveSoundPhone') : t('gLiveSoundSilent'))}${escapeHtml(why)}</span>
      <i class="g-live-meter" title="${s.levelDb == null ? '' : `${s.levelDb} dB`}"><i style="width:${pct}%"></i></i></div>`;
}

function renderLiveClock() {
  const l = gl.live;
  const el = st.body && st.body.querySelector('.g-live-clock');
  if (el && l) el.textContent = ['live', 'reconnecting'].includes(l.status) && l.liveAt ? fmtClock(Date.now() - l.liveAt) : '';
  const off = st.body && st.body.querySelector('.g-live-off');
  if (off && l && l.reconnect) {
    const next = Math.max(0, Math.ceil((l.reconnect.nextAt - Date.now()) / 1000));
    off.textContent = `${t('gLiveOffAir', fmtClock(Date.now() - l.reconnect.since))}${next ? ` · ${t('gLiveNextTry', next)}` : ''}`;
  }
}

function endedHtml(l) {
  const dur = l.liveAt && l.endedAt ? fmtClock(l.endedAt - l.liveAt) : '00:00:00';
  const failed = l.status === 'failed';
  let text = failed ? t('gLiveFailed', reasonLine(l.reason)) : l.reason && l.reason !== 'user' ? `${t('gLiveEnded', dur)} ${reasonLine(l.reason)}` : t('gLiveEnded', dur);
  if (failed && l.attempts) text += ` ${t('gLiveTried', l.attempts)}`;
  if (l.reconnects) text += ` ${t('gLiveRcDone', l.reconnects, fmtClock(l.offlineMs))}`;
  const log = gl.showLog && gl.log && gl.log.length ? `<pre class="g-live-log">${escapeHtml(gl.log.join('\n'))}</pre>` : '';
  return `<div class="${failed ? 'g-note' : 'g-keys-ok'} g-live-ended">${escapeHtml(text)}${failed && gl.log && gl.log.length ? ` <button class="btn btn-small g-live-details">${escapeHtml(t('gLiveDetails'))}</button>` : ''}${log}</div>`;
}

async function load() {
  try {
    const [status, list] = await Promise.all([dd.invoke('keys:status'), dd.invoke('keys:list')]);
    st.status = status;
    st.list = list || [];
  } catch (e) {
    st.status = { secure: false, reason: 'unavailable' };
    st.list = [];
    st.error = e.message;
  }
  render();
}

function render() {
  if (!st.body) return;
  const s = st.status || {};
  const statusHost = st.body.querySelector('.g-keys-status');
  statusHost.innerHTML = s.secure
    ? `<div class="g-keys-ok">${icon('lock', 14)} ${escapeHtml(s.store === 'demo' ? t('gKeysDemo') : t('gKeysSecure', storeName(s.store)))}</div>`
    : `<div class="g-note g-keys-insecure"><b>${escapeHtml(t('gKeysInsecure'))}</b> ${escapeHtml(reasonText(s.reason))}</div>`;

  const listHost = st.body.querySelector('.g-keys-list');
  listHost.innerHTML = st.list.length
    ? `<div class="g-rows">${st.list.map(rowHtml).join('')}</div>`
    : `<p class="g-muted g-small">${escapeHtml(t('gKeysNone'))}</p>`;
  listHost.querySelectorAll('.g-key-replace').forEach((b) => (b.onclick = () => openForm(st.list.find((e) => e.id === b.dataset.id))));
  listHost.querySelectorAll('.g-key-delete').forEach((b) => (b.onclick = () => {
    st.confirm = b.dataset.id;
    render();
  }));
  listHost.querySelectorAll('.g-key-del-yes').forEach((b) => (b.onclick = () => remove(b.dataset.id)));
  listHost.querySelectorAll('.g-key-del-no').forEach((b) => (b.onclick = () => {
    st.confirm = null;
    render();
  }));
  renderForm();
  renderGoLive();
}

function entryName(e) {
  return e.label || platformName(e.platform);
}

function rowHtml(e) {
  const name = entryName(e);
  const confirm = st.confirm === e.id
    ? `<div class="g-job-confirm g-key-confirm">${escapeHtml(t('gKeysDeleteAsk', name))}
        <button class="btn btn-small btn-danger g-key-del-yes" data-id="${escapeHtml(e.id)}">${escapeHtml(t('delete'))}</button>
        <button class="btn btn-small g-key-del-no" data-id="${escapeHtml(e.id)}">${escapeHtml(t('cancel'))}</button></div>`
    : '';
  return `<div class="g-row g-key" data-id="${escapeHtml(e.id)}">
      <div class="g-st-ico g-key-ico">${icon('broadcast', 18)}</div>
      <div class="g-row-txt"><b>${escapeHtml(name)}</b>
        <span>${escapeHtml(platformName(e.platform))} · ${escapeHtml(e.host)} · ${escapeHtml(t('gKeysSavedOn', fmtDate(e.updatedAt || e.savedAt)))}</span>${confirm}</div>
      <button class="btn btn-small g-key-replace" data-id="${escapeHtml(e.id)}" ${st.status && st.status.secure ? '' : 'disabled'}>${escapeHtml(t('gKeysReplace'))}</button>
      <button class="btn btn-small g-key-delete" data-id="${escapeHtml(e.id)}">${icon('trash', 14)}${escapeHtml(t('delete'))}</button>
    </div>`;
}

function openForm(entry) {
  st.form = entry ? { id: entry.id, platform: entry.platform, label: entry.label || '', name: entryName(entry) } : { id: null, platform: 'youtube', label: '' };
  st.error = null;
  renderForm();
  const first = st.body && st.body.querySelector(entry ? '.g-key-server' : '.g-key-platform');
  if (first) first.focus();
}

function renderForm() {
  const host = st.body && st.body.querySelector('.g-keys-form-host');
  if (!host) return;
  const secure = st.status && st.status.secure;
  if (!st.form) {
    host.innerHTML = `<button class="btn btn-small g-key-add" ${secure ? '' : 'disabled'}>${icon('plus', 14)}${escapeHtml(t('gKeysAdd'))}</button>`;
    host.querySelector('.g-key-add').onclick = () => openForm(null);
    return;
  }
  const f = st.form;
  const replacing = !!f.id;
  host.innerHTML = `<form class="g-card-box g-keys-form" autocomplete="off">
      <h4>${escapeHtml(replacing ? t('gKeysReplaceTitle', f.name) : t('gKeysAdd'))}</h4>
      <label>${escapeHtml(t('gKeysPlatform'))}<select class="g-key-platform">${PLATFORMS.map(([id]) => `<option value="${id}" ${id === f.platform ? 'selected' : ''}>${escapeHtml(platformName(id))}</option>`).join('')}</select></label>
      <label>${escapeHtml(t('gKeysName'))}<input type="text" class="g-key-label" maxlength="60" spellcheck="false" value="${escapeHtml(f.label)}"></label>
      <label>${escapeHtml(t('gKeysServer'))}<input type="text" class="g-key-server" spellcheck="false" autocapitalize="off" placeholder="${escapeHtml(replacing ? t('gKeysKeep') : 'rtmps://…')}" value="${escapeHtml(f.serverDraft || '')}"></label>
      <label>${escapeHtml(t('gKeysKey'))}<input type="password" class="g-key-key" spellcheck="false" autocomplete="new-password" placeholder="${escapeHtml(replacing ? t('gKeysKeep') : '')}"></label>
      <p class="g-muted g-small">${escapeHtml(replacing ? t('gKeysKeepHint') : t('gKeysHint'))}</p>
      ${st.error ? `<div class="g-note g-key-error">${escapeHtml(st.error)}</div>` : ''}
      <div class="g-job-actions"><button type="submit" class="btn btn-small btn-primary g-key-save" ${secure ? '' : 'disabled'}>${icon('lock', 14)}${escapeHtml(t('gKeysSave'))}</button>
        <button type="button" class="btn btn-small g-key-cancel">${escapeHtml(t('cancel'))}</button></div>
    </form>`;
  const form = host.querySelector('form');
  form.onsubmit = (e) => {
    e.preventDefault();
    save(form);
  };
  host.querySelector('.g-key-cancel').onclick = () => {
    st.form = null;
    st.error = null;
    renderForm();
  };
}

async function save(form) {
  if (st.busy) return;
  const keyInput = form.querySelector('.g-key-key');
  const serverInput = form.querySelector('.g-key-server');
  const entry = {
    id: st.form.id || undefined,
    platform: form.querySelector('.g-key-platform').value,
    label: form.querySelector('.g-key-label').value.trim(),
    server: serverInput.value.trim(),
    key: keyInput.value.trim(),
  };
  st.form.platform = entry.platform;
  st.form.label = entry.label;
  st.form.serverDraft = entry.server; // kept only while the form is open, so a typo in the key needs no re-paste
  st.busy = true;
  form.querySelector('.g-key-save').disabled = true;
  try {
    await dd.invoke('keys:save', entry);
    st.form = null;
    st.error = null;
    toast(t('gKeysSaved'), 'ok', 1800);
  } catch (e) {
    st.error = errorText(e.message);
  } finally {
    // the key never stays in the page: the key field is always emptied and is never kept in memory
    entry.key = '';
    keyInput.value = '';
    st.busy = false;
  }
  await load();
}

async function remove(id) {
  try {
    await dd.invoke('keys:remove', id);
    toast(t('gKeysDeleted'), 'ok', 1500);
  } catch (e) {
    toast(errorText(e.message), 'error', 3000);
  }
  st.confirm = null;
  if (st.form && st.form.id === id) st.form = null;
  await load();
}

// ------------------------------------------------------------------ overlay (T09a)

const ENCODER_NAMES = { libx264: 'x264', h264_videotoolbox: 'Apple VideoToolbox', h264_nvenc: 'NVIDIA NVENC', h264_qsv: 'Intel Quick Sync', h264_amf: 'AMD AMF' };
const encoderName = (n) => ENCODER_NAMES[n] || n || '';

function ovSettings() {
  const v = (state.settings && state.settings.liveOverlay) || {};
  return {
    enabled: v.enabled === true,
    text: typeof v.text === 'string' ? v.text : '',
    position: OV.POSITIONS.includes(v.position) ? v.position : 'top-left',
    size: ['s', 'm', 'l'].includes(v.size) ? v.size : 'm',
  };
}

let saveTimer = 0;
function saveOverlay(patch) {
  const next = { ...ovSettings(), ...patch };
  state.settings = { ...(state.settings || {}), liveOverlay: next };
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    dd.invoke('settings:set', { liveOverlay: ovSettings() }).then((s) => {
      if (s) state.settings = s;
    }).catch(() => {});
  }, 300);
  return next;
}

// The size of the chosen window's picture (what the overlay is drawn for)
function pictureSize() {
  const v = liveWindowView(gl.sessionId);
  return v && v.width && v.height ? { width: v.width, height: v.height } : { width: 1280, height: 720 };
}

// What the check and the start get: the picture (PNG bytes) and a position name, or nothing
async function overlayOpts() {
  const o = ovSettings();
  if (!o.enabled || !OV.cleanText(o.text)) return {};
  const { width, height } = pictureSize();
  const c = OV.overlayCanvas(o.text, { size: o.size, videoWidth: width, videoHeight: height });
  if (!c) return {};
  return { overlay: { png: await OV.canvasPng(c), position: o.position } };
}

const POS_KEYS = { 'top-left': 'gOvTopLeft', 'top-center': 'gOvTopCenter', 'top-right': 'gOvTopRight', 'bottom-left': 'gOvBottomLeft', 'bottom-center': 'gOvBottomCenter', 'bottom-right': 'gOvBottomRight' };

function overlayHtml() {
  const o = ovSettings();
  const empty = o.enabled && !OV.cleanText(o.text);
  return `<div class="g-ov">
      <label class="g-ov-on"><input type="checkbox" class="g-ov-enable" ${o.enabled ? 'checked' : ''}> <b>${escapeHtml(t('gOvTitle'))}</b></label>
      ${o.enabled ? `<div class="g-ov-fields">
        <label>${escapeHtml(t('gOvText'))}<input type="text" class="g-ov-text" maxlength="${OV.MAX_TEXT}" spellcheck="false" dir="auto" placeholder="${escapeHtml(t('gOvTextHint'))}" value="${escapeHtml(o.text)}"></label>
        <label>${escapeHtml(t('gOvPosition'))}<select class="g-ov-pos">${OV.POSITIONS.map((p) => `<option value="${p}" ${p === o.position ? 'selected' : ''}>${escapeHtml(t(POS_KEYS[p]))}</option>`).join('')}</select></label>
        <label>${escapeHtml(t('gOvSize'))}<select class="g-ov-size">${['s', 'm', 'l'].map((z) => `<option value="${z}" ${z === o.size ? 'selected' : ''}>${escapeHtml(t(`gOvSize${z.toUpperCase()}`))}</option>`).join('')}</select></label>
      </div>
      <div class="g-ov-preview-box"><canvas class="g-ov-preview" width="480" height="270"></canvas><span class="g-small g-muted">${escapeHtml(t('gOvPreview'))}</span></div>
      ${empty ? `<p class="g-note g-small g-ov-empty">${escapeHtml(t('gOvEmpty'))}</p>` : ''}
      <p class="g-muted g-small">${escapeHtml(t('gOvCost'))}</p>` : `<p class="g-muted g-small">${escapeHtml(t('gOvOffNote'))}</p>`}
    </div>`;
}

function wireOverlay(host) {
  const en = host.querySelector('.g-ov-enable');
  if (en) en.onchange = () => {
    saveOverlay({ enabled: en.checked });
    gl.check = null; // the check covers the overlay: it has to run again
    gl.confirm = false;
    renderGoLive();
  };
  const text = host.querySelector('.g-ov-text');
  if (text) text.oninput = () => {
    const before = !!OV.cleanText(ovSettings().text);
    saveOverlay({ text: text.value.slice(0, OV.MAX_TEXT) });
    if (before !== !!OV.cleanText(text.value)) {
      // the overlay appears or disappears: the check has to cover it
      gl.check = null;
      gl.confirm = false;
      const box = host.querySelector('.g-ov-empty');
      if (box) box.remove();
      const go = host.querySelector('.g-live-go');
      if (go) go.disabled = true;
    }
    drawPreview();
  };
  const pos = host.querySelector('.g-ov-pos');
  if (pos) pos.onchange = () => {
    saveOverlay({ position: pos.value });
    drawPreview();
  };
  const size = host.querySelector('.g-ov-size');
  if (size) size.onchange = () => {
    saveOverlay({ size: size.value });
    drawPreview();
  };
  drawPreview();
}

// The chosen window's current picture, scaled, with the overlay drawn where the stream will have it
function drawPreview() {
  const cv = st.body && st.body.querySelector('.g-ov-preview');
  if (!cv) return;
  const o = ovSettings();
  const v = liveWindowView(gl.sessionId);
  const { width, height } = pictureSize();
  const scale = Math.min(480 / width, 270 / height);
  cv.width = Math.max(1, Math.round(width * scale));
  cv.height = Math.max(1, Math.round(height * scale));
  const g = cv.getContext('2d');
  g.fillStyle = '#0b0d14';
  g.fillRect(0, 0, cv.width, cv.height);
  if (v && v.canvas && v.canvas.width) {
    try {
      g.drawImage(v.canvas, 0, 0, cv.width, cv.height);
    } catch {
      /* the window has no picture yet */
    }
  }
  const ov = OV.overlayCanvas(o.text, { size: o.size, videoWidth: width, videoHeight: height });
  if (!ov) return;
  const at = OV.overlayPlace(o.position, width, height, ov.width, ov.height);
  g.drawImage(ov, at.x * scale, at.y * scale, ov.width * scale, ov.height * scale);
  cv.dataset.overlay = `${o.position}|${o.size}|${ov.width}x${ov.height}`;
}

// While live: is the overlay on, and if not, why
function liveOverlayHtml(ov) {
  if (!ov) return '';
  const line = ov.active ? t('gOvLiveOn', encoderName(ov.encoder), fmtRate(ov.kbps)) : `${t('gOvLiveOff')} ${ovWhy(ov.off)}`;
  return `<div class="g-small g-live-ov ${ov.active ? 'on' : 'off'}"><b>${escapeHtml(t('gOvTitleShort'))}</b><span>${escapeHtml(line)}</span></div>`;
}
