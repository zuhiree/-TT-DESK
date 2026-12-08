// Battery panel (from the taskbar battery): power mode (battery saver / balanced / gaming), screen
// timeout and "stay on while charging". Everything is changed on the phone through the main process,
// which only sends documented Android settings (see parsers.js powerCommands).
//
// Gaming mode = battery saver off + the screen stays on for 30 minutes + Android's performance game mode
// for the games you open (on phones and games that support it, Android 12+). Turning it off puts the
// screen timeout and the games' modes back the way they were.
import { state, on, emit } from '../store.js';
import { t } from '../i18n.js';
import { icon, escapeHtml } from '../icons.js';
import { dd } from '../bridge.js';
import { toast } from './toast.js';
import { anchorPopover, closePopover, place } from './popover.js';

export const TIMEOUTS = [15000, 30000, 60000, 120000, 300000, 600000, 1800000];
const GAMING_TIMEOUT = 1800000;
// never asked for a game mode: home screens, TT Desk's own mirror window, system apps
const NOT_GAMES = /^(__mirror__|com\.(miui\.home|android\.launcher\d?|google\.android\.apps\.nexuslauncher|sec\.android\.app\.launcher|android\.settings|android\.systemui))$/;

let pop = null;
let anchorEl = null;
let note = '';
let busy = false;

export function initPower() {
  on('device-selected', () => {
    state.power = null;
    refreshPower();
  });
  on('app-opened', (pkg) => {
    if (gamingActive() && pkg && !NOT_GAMES.test(pkg)) boostGame(pkg, true);
  });
  setInterval(refreshPower, 60000);
}

export function gamingActive() {
  const g = state.settings.gaming;
  return !!(g && state.serial && g.serial === state.serial);
}

// saver | balanced | gaming
export function powerMode() {
  if (gamingActive()) return 'gaming';
  return state.power && state.power.saver ? 'saver' : 'balanced';
}

export async function refreshPower() {
  if (!state.serial) return;
  try {
    state.power = await dd.invoke('device:power', state.serial);
  } catch {
    state.power = null;
  }
  emit('power', state.power);
  if (pop) render();
}

async function setPower(patch) {
  const r = await dd.invoke('device:set-power', state.serial, patch);
  state.power = r.state;
  emit('power', state.power);
  return r;
}

async function saveSettings(patch) {
  state.settings = await dd.invoke('settings:set', patch);
  emit('settings', state.settings);
}

function appName(pkg) {
  const a = state.apps.find((x) => x.pkg === pkg);
  return a ? a.name : pkg;
}

// Asks Android for its performance game mode for one app; remembers it so it can be undone
async function boostGame(pkg, quiet) {
  if (!state.device || !(state.device.sdk >= 31)) return { ok: false, old: true };
  try {
    const r = await setPower({ game: { pkg, mode: 'performance' } });
    if (r.game && r.game.ok) {
      const g = state.settings.gaming;
      if (g && !g.pkgs.includes(pkg)) await saveSettings({ gaming: { ...g, pkgs: [...g.pkgs, pkg] } });
      if (quiet) toast(t('pwGameBoosted', appName(pkg)), 'ok', 4000);
      return { ok: true };
    }
  } catch {
    /* not a game, or the phone has no game modes */
  }
  return { ok: false };
}

async function startGaming() {
  const before = state.power || {};
  await setPower({ saver: false, timeoutMs: GAMING_TIMEOUT });
  await saveSettings({ gaming: { serial: state.serial, timeoutMs: before.timeoutMs || null, pkgs: [] } });
  // the games that are already open
  const open = new Set();
  for (const w of document.querySelectorAll('.dwin[data-pkg]')) open.add(w.dataset.pkg);
  try {
    const fg = await dd.invoke('device:foreground', state.serial);
    if (fg) open.add(fg);
  } catch {
    /* ignore */
  }
  const boosted = [];
  let old = false;
  for (const pkg of open) {
    if (NOT_GAMES.test(pkg)) continue;
    const r = await boostGame(pkg, false);
    if (r.ok) boosted.push(appName(pkg));
    if (r.old) old = true;
  }
  if (old) note = t('pwGameOld');
  else note = boosted.length ? t('pwGameOn', boosted.join('، ')) : t('pwGameWaiting');
}

async function stopGaming() {
  const g = state.settings.gaming;
  if (!g) return;
  const patch = { saver: false };
  if (Number.isInteger(g.timeoutMs) && g.timeoutMs >= 5000) patch.timeoutMs = g.timeoutMs;
  await setPower(patch).catch(() => {});
  for (const pkg of g.pkgs || []) await setPower({ game: { pkg, mode: 'standard' } }).catch(() => {});
  await saveSettings({ gaming: null });
}

async function setMode(mode) {
  if (busy || !state.serial) return;
  busy = true;
  note = '';
  render();
  try {
    if (mode !== 'gaming' && gamingActive()) await stopGaming();
    if (mode === 'saver') {
      await setPower({ saver: true });
      if (!state.power.saver) note = t('pwSaverBlocked');
    } else if (mode === 'balanced') {
      await setPower({ saver: false });
    } else if (mode === 'gaming' && !gamingActive()) {
      await startGaming();
    }
  } catch (e) {
    toast(e.message, 'error');
  }
  busy = false;
  render();
}

export function togglePowerPanel(anchor) {
  if (pop) {
    closePopover(pop);
    return;
  }
  anchorEl = anchor;
  note = '';
  pop = document.createElement('div');
  pop.className = 'tb-pop power-pop glass';
  render();
  anchorPopover(pop, anchor, () => (pop = null));
  refreshPower();
}

function timeoutLabel(ms) {
  if (ms < 60000) return t('pwSeconds', ms / 1000);
  return t('pwMinutes', ms / 60000);
}

function batteryIcon(b, size = 1) {
  const lvl = Math.max(0, Math.min(100, b.level ?? 0));
  const col = lvl <= 15 ? '#ff5d5d' : lvl <= 30 ? '#ffb547' : '#4ade80';
  return `<svg width="${52 * size}" height="${28 * size}" viewBox="0 0 26 14"><rect x="0.8" y="0.8" width="21.4" height="12.4" rx="3" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="23" y="4.5" width="2.2" height="5" rx="1" fill="currentColor"/><rect x="2.6" y="2.6" width="${(17.8 * lvl) / 100}" height="8.8" rx="1.6" fill="${col}"/>${b.charging ? '<path d="M12.5 2.5L8.5 7.6h3l-1 3.9 4-5.1h-3z" fill="#fff" stroke="#123" stroke-width=".5"/>' : ''}</svg>`;
}

function render() {
  if (!pop) return;
  const b = state.battery || {};
  const p = state.power;
  const mode = powerMode();
  const sdkOk = state.device && state.device.sdk >= 31;
  const status = b.full ? t('pwFull') : b.charging ? t('charging') : b.plugged ? t('pwPlugged') : t('pwOnBattery');
  const modes = [
    ['saver', 'leaf', t('pwSaver')],
    ['balanced', 'balance', t('pwBalanced')],
    ['gaming', 'gamepad', t('pwGaming')],
  ];
  const explain = { saver: t('pwSaverInfo'), balanced: t('pwBalancedInfo'), gaming: sdkOk ? t('pwGamingInfo') : t('pwGamingInfoOld') }[mode];
  const timeouts = p && p.timeoutMs && !TIMEOUTS.includes(p.timeoutMs) ? [...TIMEOUTS, p.timeoutMs].sort((x, y) => x - y) : TIMEOUTS;
  pop.innerHTML = `
    <div class="pw-head">
      <div class="pw-bat">${batteryIcon(b, 1)}</div>
      <div class="pw-level"><b>${b.level != null ? b.level + '%' : '--'}</b><span>${escapeHtml(status)}</span></div>
      <button class="icon-btn pw-refresh" title="${t('refresh')}">${icon('refresh', 15)}</button>
    </div>
    <div class="pop-sec">${icon('bolt', 15)}<span>${t('pwMode')}</span></div>
    <div class="pw-modes${busy ? ' busy' : ''}">${modes.map(([m, ic, label]) => `<button class="pw-mode${mode === m ? ' on' : ''}" data-m="${m}" ${p ? '' : 'disabled'}>${icon(ic, 20)}<span>${label}</span></button>`).join('')}</div>
    <div class="pw-note">${escapeHtml(note || (p ? explain : t('pwUnavailable')))}</div>
    <div class="pop-sec">${icon('screen', 15)}<span>${t('pwScreen')}</span></div>
    <label class="pop-row"><span>${t('pwTimeout')}</span>
      <select class="pw-timeout" ${p && mode !== 'gaming' ? '' : 'disabled'}>${timeouts.map((ms) => `<option value="${ms}" ${p && p.timeoutMs === ms ? 'selected' : ''}>${timeoutLabel(ms)}</option>`).join('')}</select></label>
    <label class="pop-row"><span>${t('pwStayOn')}</span><input type="checkbox" class="pw-stay" ${p && p.stayOn ? 'checked' : ''} ${p ? '' : 'disabled'}><i class="switch"></i></label>`;
  pop.querySelectorAll('.pw-mode').forEach((btn) => (btn.onclick = () => setMode(btn.dataset.m)));
  pop.querySelector('.pw-refresh').onclick = () => refreshPower();
  pop.querySelector('.pw-timeout').onchange = async (e) => {
    try {
      await setPower({ timeoutMs: parseInt(e.target.value, 10) });
    } catch (err) {
      toast(err.message, 'error');
    }
    render();
  };
  pop.querySelector('.pw-stay').onchange = async (e) => {
    try {
      await setPower({ stayOn: e.target.checked });
    } catch (err) {
      toast(err.message, 'error');
    }
    render();
  };
  if (anchorEl && pop.isConnected) place(pop, anchorEl);
}
