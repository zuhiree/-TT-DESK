// Taskbar: device controls, app launcher, pinned & running apps, audio, notifications, battery, clock.
// Every item can be moved, hidden and brought back (right-click → Customize taskbar), and the taskbar
// can sit on any side of the screen. Skins with the "dock" layout split it like a Mac: a thin bar at
// the top for the controls and a dock at the bottom for the apps. Layout rules live in tblayout.js.
import { state, on, emit, appByPkg } from '../store.js';
import { t, getLang } from '../i18n.js';
import { icon, appIconHtml, fallbackIcon, escapeHtml } from '../icons.js';
import { dd } from '../bridge.js';
import { toggleDrawer } from './drawer.js';
import { appContextMenu } from './appmenu.js';
import { contextMenu, toast } from './toast.js';
import * as C from '../controller.js';
import { supportButton } from './support.js';
import { skinChoice } from '../theme.js';
import { anchorPopover, closePopover, place } from './popover.js';
import { formatTime, formatDate, clockPrefs, toggleClockPanel } from './clock.js';
import { initPower, togglePowerPanel, powerMode } from './power.js';
import { TB_ZONES, TB_LOCKED, normalizeItems, moveItem, hideItem, showItem, effectivePosition, useDock, isDefault } from './tblayout.js';

let bar;
let topbar;
let parking;
let notifPanel;
let wmRef;
const items = {};
const zones = { bar: {}, top: {} };
let editing = false;
let editPanel = null;

function makeItems() {
  const html = {
    device: `<button class="tb-btn tb-device" title="${t('switchDevice')}">${icon('phone', 18)}<span class="tb-device-name"></span></button>`,
    nav: `<div class="tb-group glass-chip">
        <button class="tb-btn" data-k="back" title="${t('back')}">${icon('back', 18)}</button>
        <button class="tb-btn" data-k="home" title="${t('home')}">${icon('home', 17)}</button>
        <button class="tb-btn" data-k="recents" title="${t('recents')}">${icon('recents', 16)}</button></div>`,
    keys: `<div class="tb-group glass-chip">
        <button class="tb-btn tb-screen" title="${t('screenOff')}">${icon('power', 17)}</button>
        <button class="tb-btn" data-k="volDown" title="${t('volDown')}">${icon('volDown', 18)}</button>
        <button class="tb-btn" data-k="volUp" title="${t('volUp')}">${icon('volUp', 18)}</button></div>`,
    start: `<button class="tb-start" title="${t('apps')}">${icon('grid', 20)}</button>`,
    apps: '<div class="tb-apps"></div>',
    audio: `<button class="tb-btn glass-chip tb-audio" title="${t('audioOff')}">${icon('speakerOff', 18)}</button>`,
    bell: `<button class="tb-btn glass-chip tb-bell" title="${t('notifications')}">${icon('bell', 18)}<span class="badge"></span></button>`,
    battery: `<button class="tb-battery glass-chip" title="${t('pwMode')}"><span class="bat-mode"></span><span class="bat-ico"></span><span class="bat-txt">--%</span></button>`,
    settings: `<button class="tb-btn glass-chip tb-settings" title="${t('settings')}">${icon('gear', 18)}</button>`,
    clock: `<button class="tb-clock glass-chip" title="${t('clockSettings')}"><div class="tb-time"></div><div class="tb-date"></div></button>`,
    fullscreen: `<button class="tb-btn glass-chip tb-fs" title="${t('fullscreen')}">${icon('expand', 17)}</button>`,
  };
  const tmp = document.createElement('div');
  for (const [id, h] of Object.entries(html)) {
    tmp.innerHTML = h.trim();
    items[id] = tmp.firstElementChild;
  }
  items.support = supportButton('chip');
  for (const [id, el] of Object.entries(items)) el.dataset.item = id;
}

function zoneEl(where, zone) {
  const z = document.createElement('div');
  z.className = `tb-zone tb-${zone === 'start' ? 'left' : zone === 'end' ? 'right' : 'center'}`;
  z.dataset.zone = zone;
  zones[where][zone] = z;
  return z;
}

export function initTaskbar(root, wm) {
  bar = root;
  wmRef = wm;
  makeItems();
  bar.innerHTML = '';
  for (const z of TB_ZONES) bar.appendChild(zoneEl('bar', z));
  topbar = document.createElement('div');
  topbar.className = 'topbar';
  topbar.hidden = true;
  topbar.appendChild(zoneEl('top', 'start'));
  topbar.appendChild(Object.assign(document.createElement('div'), { className: 'topbar-fill' }));
  topbar.appendChild(zoneEl('top', 'end'));
  bar.parentElement.appendChild(topbar);
  parking = document.createElement('div');
  parking.hidden = true;
  bar.parentElement.appendChild(parking);

  items.nav.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => C.deviceKey(b.dataset.k)));
  items.keys.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => C.deviceKey(b.dataset.k)));
  items.keys.querySelector('.tb-screen').onclick = () => C.toggleScreen();
  items.start.onclick = () => toggleDrawer();
  items.audio.onclick = () => C.toggleAudio();
  items.bell.onclick = () => toggleNotifications();
  items.battery.onclick = () => (state.serial ? togglePowerPanel(items.battery) : null);
  items.clock.onclick = () => toggleClockPanel(items.clock);
  items.settings.onclick = () => import('./settings.js').then((m) => m.openSettings('general'));
  items.fullscreen.onclick = () => dd.invoke('window:fullscreen').catch(() => {});
  items.device.onclick = () => toggleDevicePop(items.device);
  dd.on('window:fullscreen', (fs) => (items.fullscreen.innerHTML = icon(fs ? 'shrink' : 'expand', 17)));

  for (const host of [bar, topbar]) {
    host.addEventListener('contextmenu', (e) => {
      if (e.target.closest('.tb-app')) return;
      e.preventDefault();
      taskbarMenu(e.clientX, e.clientY);
    });
    // while customizing, items are dragged instead of clicked
    host.addEventListener('click', (e) => {
      if (editing && !e.target.closest('.tb-hide')) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
    host.addEventListener('pointerdown', (e) => editing && startItemDrag(e), true);
  }

  initPower();
  setInterval(tickClock, 1000);
  layout();
  on('windows-changed', () => renderApps());
  on('settings', () => layout());
  on('skin-changed', () => layout());
  on('apps', () => renderApps());
  on('app-icon', () => renderApps());
  on('battery', renderBattery);
  on('power', () => renderBattery(state.battery));
  on('notifications', renderBadge);
  on('audio', (v) => {
    const b = items.audio;
    b.innerHTML = icon(v ? 'speaker' : 'speakerOff', 18);
    b.classList.toggle('on', v);
    b.title = v ? t('audioOn') : t('audioOff');
  });
  on('screen-power', (onState) => {
    const b = items.keys.querySelector('.tb-screen');
    b.classList.toggle('on', !onState);
    b.title = onState ? t('screenOff') : t('screenOn');
  });
  on('device-selected', (d) => {
    items.device.querySelector('.tb-device-name').textContent = d.model || '';
    items.audio.disabled = !d.canAudio;
    if (!d.canAudio) items.audio.title = t('audioUnsupported');
    renderApps();
  });
}

// ------------------------------------------------------------------ layout
export function taskbarPosition() {
  return effectivePosition(state.settings.taskbarPos, skinChoice('taskbarPosition'));
}

function layout() {
  const cfg = normalizeItems(state.settings.taskbarItems);
  const pos = taskbarPosition();
  const dock = useDock(skinChoice('taskbarLayout'), pos);
  const cl = document.body.classList;
  for (const p of ['bottom', 'top', 'left', 'right']) cl.toggle(`tb-pos-${p}`, p === pos);
  cl.toggle('tb-vertical', pos === 'left' || pos === 'right');
  cl.toggle('tb-dock', dock);
  topbar.hidden = !dock;
  for (const zone of TB_ZONES) {
    const host = dock && zone !== 'center' ? zones.top[zone] : zones.bar[zone];
    for (const id of cfg[zone]) host.appendChild(items[id]);
  }
  for (const id of cfg.hidden) parking.appendChild(items[id]);
  renderApps();
  tickClock();
  renderBattery(state.battery);
  if (editing) renderEditPanel();
  emit('taskbar-layout', { position: pos, dock });
}

async function saveSettings(patch) {
  state.settings = await dd.invoke('settings:set', patch);
  emit('settings', state.settings);
}

function setPosition(p) {
  saveSettings({ taskbarPos: p });
}

function taskbarMenu(x, y) {
  const cur = state.settings.taskbarPos || 'auto';
  const pos = (p, label) => ({ label, icon: cur === p ? icon('check', 16) : '<span class="ico-sp"></span>', action: () => setPosition(p) });
  contextMenu(x, y, [
    { label: t('tbCustomize'), icon: icon('move', 16), action: () => startEdit() },
    { separator: true },
    pos('auto', t('tbPosAuto')),
    pos('bottom', t('tbPosBottom')),
    pos('top', t('tbPosTop')),
    pos('left', t('tbPosLeft')),
    pos('right', t('tbPosRight')),
    { separator: true },
    { label: t('settings'), icon: icon('gear', 16), action: () => import('./settings.js').then((m) => m.openSettings('general')) },
  ]);
}

// ------------------------------------------------------------------ customize (edit mode)
export function startEdit() {
  if (editing) return;
  editing = true;
  document.body.classList.add('tb-editing');
  for (const [id, el] of Object.entries(items)) {
    if (TB_LOCKED.includes(id)) continue;
    const h = document.createElement('button');
    h.className = 'tb-hide';
    h.title = t('tbHide');
    h.innerHTML = icon('eyeOff', 12);
    h.onclick = (e) => {
      e.stopPropagation();
      saveSettings({ taskbarItems: hideItem(state.settings.taskbarItems, id) });
    };
    el.appendChild(h);
  }
  editPanel = document.createElement('div');
  editPanel.className = 'tb-edit glass';
  document.getElementById('app').appendChild(editPanel);
  renderEditPanel();
}

function endEdit() {
  editing = false;
  document.body.classList.remove('tb-editing');
  document.querySelectorAll('.tb-hide').forEach((h) => h.remove());
  if (editPanel) editPanel.remove();
  editPanel = null;
}

const ITEM_LABEL = {
  device: 'switchDevice', nav: 'tbNav', keys: 'tbKeys', support: 'supportShort', audio: 'tbAudio', bell: 'notifications',
  battery: 'pwMode', settings: 'settings', clock: 'clockSettings', fullscreen: 'fullscreen', start: 'apps', apps: 'tbApps',
};
const ITEM_ICON = { device: 'phone', nav: 'home', keys: 'volUp', support: 'coffee', audio: 'speaker', bell: 'bell', battery: 'battery', settings: 'gear', clock: 'clock', fullscreen: 'expand' };

function renderEditPanel() {
  if (!editPanel) return;
  const cfg = normalizeItems(state.settings.taskbarItems);
  const cur = state.settings.taskbarPos || 'auto';
  const posBtn = (p, label) => `<button class="${cur === p ? 'on' : ''}" data-pos="${p}">${label}</button>`;
  editPanel.innerHTML = `
    <div class="tbe-head">${icon('move', 18)}<b>${t('tbCustomize')}</b></div>
    <p class="tbe-hint">${t('tbHint')}</p>
    <div class="pop-sec">${icon('taskbar', 15)}<span>${t('tbPosition')}</span></div>
    <div class="seg tbe-pos">${posBtn('auto', t('tbPosAuto'))}${posBtn('bottom', t('tbPosBottom'))}${posBtn('top', t('tbPosTop'))}${posBtn('left', t('tbPosLeft'))}${posBtn('right', t('tbPosRight'))}</div>
    <div class="pop-sec">${icon('eyeOff', 15)}<span>${t('tbHidden')}</span></div>
    <div class="tbe-hidden">${cfg.hidden.length ? cfg.hidden.map((id) => `<button class="tbe-chip" data-show="${id}">${icon(ITEM_ICON[id] || 'plus', 14)}<span>${escapeHtml(t(ITEM_LABEL[id] || id))}</span>${icon('plus', 13)}</button>`).join('') : `<span class="tbe-none">${t('tbNoneHidden')}</span>`}</div>
    <div class="tbe-actions"><button class="btn btn-small" data-a="reset" ${isDefault(cfg) && cur === 'auto' ? 'disabled' : ''}>${t('tbReset')}</button><button class="btn btn-small btn-primary" data-a="done">${t('done')}</button></div>`;
  editPanel.querySelectorAll('[data-pos]').forEach((b) => (b.onclick = () => setPosition(b.dataset.pos)));
  editPanel.querySelectorAll('[data-show]').forEach((b) => (b.onclick = () => saveSettings({ taskbarItems: showItem(state.settings.taskbarItems, b.dataset.show) })));
  editPanel.querySelector('[data-a=reset]').onclick = () => saveSettings({ taskbarItems: null, taskbarPos: 'auto' });
  editPanel.querySelector('[data-a=done]').onclick = () => endEdit();
  // next to the taskbar, on the side of the free space
  requestAnimationFrame(() => editPanel && place(editPanel, bar));
}

function startItemDrag(e) {
  if (e.button !== 0 || e.target.closest('.tb-hide')) return;
  const el = e.target.closest('[data-item]');
  if (!el) return;
  e.preventDefault();
  e.stopPropagation();
  const sx = e.clientX;
  const sy = e.clientY;
  let ghost = null;
  const vertical = document.body.classList.contains('tb-vertical');
  const rtl = document.documentElement.dir === 'rtl';
  const liveZones = () => [...bar.querySelectorAll('.tb-zone'), ...(topbar.hidden ? [] : topbar.querySelectorAll('.tb-zone'))];
  const move = (ev) => {
    if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
    if (!ghost) {
      ghost = el.cloneNode(true);
      ghost.classList.add('tb-ghost');
      ghost.querySelector('.tb-hide')?.remove();
      document.body.appendChild(ghost);
      el.classList.add('tb-dragging');
    }
    ghost.style.left = ev.clientX + 'px';
    ghost.style.top = ev.clientY + 'px';
    // find the closest zone, then the slot inside it, and move the real item there
    let best = null;
    for (const z of liveZones()) {
      const r = z.getBoundingClientRect();
      const dx = ev.clientX < r.left ? r.left - ev.clientX : ev.clientX > r.right ? ev.clientX - r.right : 0;
      const dy = ev.clientY < r.top ? r.top - ev.clientY : ev.clientY > r.bottom ? ev.clientY - r.bottom : 0;
      const d = Math.hypot(dx, dy);
      if (!best || d < best.d) best = { d, z };
    }
    if (!best) return;
    const vert = vertical && best.z.closest('.taskbar');
    const others = [...best.z.children].filter((c) => c !== el && c.dataset.item);
    let before = null;
    for (const c of others) {
      const r = c.getBoundingClientRect();
      const mid = vert ? r.top + r.height / 2 : r.left + r.width / 2;
      const p = vert ? ev.clientY : ev.clientX;
      if (vert || !rtl ? p < mid : p > mid) {
        before = c;
        break;
      }
    }
    if (before) {
      if (el.nextSibling !== before || el.parentElement !== best.z) best.z.insertBefore(el, before);
    } else if (best.z.lastElementChild !== el) best.z.appendChild(el);
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    if (!ghost) return;
    ghost.remove();
    el.classList.remove('tb-dragging');
    // read the new order back from the screen
    const id = el.dataset.item;
    const zone = el.parentElement.dataset.zone;
    const index = [...el.parentElement.children].filter((c) => c.dataset.item).indexOf(el);
    saveSettings({ taskbarItems: moveItem(state.settings.taskbarItems, id, zone, index) });
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

// ------------------------------------------------------------------ clock & battery
function tickClock() {
  const d = new Date();
  const p = clockPrefs();
  items.clock.querySelector('.tb-time').textContent = formatTime(d);
  const date = items.clock.querySelector('.tb-date');
  date.textContent = p.date ? formatDate(d) : '';
  date.hidden = !p.date;
}

function renderBattery(b) {
  const el = items.battery;
  const mode = state.power ? powerMode() : 'balanced';
  el.classList.toggle('mode-saver', mode === 'saver');
  el.classList.toggle('mode-gaming', mode === 'gaming');
  el.querySelector('.bat-mode').innerHTML = mode === 'saver' ? icon('leaf', 14) : mode === 'gaming' ? icon('gamepad', 15) : '';
  if (!b || b.level == null) return;
  const lvl = Math.max(0, Math.min(100, b.level));
  const col = lvl <= 15 ? '#ff5d5d' : lvl <= 30 ? '#ffb547' : mode === 'saver' ? '#facc15' : '#4ade80';
  el.querySelector('.bat-ico').innerHTML = `<svg width="26" height="14" viewBox="0 0 26 14"><rect x="0.8" y="0.8" width="21.4" height="12.4" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="23" y="4.5" width="2.2" height="5" rx="1" fill="currentColor"/><rect x="2.6" y="2.6" width="${(17.8 * lvl) / 100}" height="8.8" rx="1.6" fill="${col}"/>${b.charging ? '<path d="M12.5 2.5L8.5 7.6h3l-1 3.9 4-5.1h-3z" fill="#fff" stroke="#123" stroke-width=".5"/>' : ''}</svg>`;
  el.querySelector('.bat-txt').textContent = `${lvl}%`;
  el.title = t('battery', lvl) + (b.charging ? ` · ${t('charging')}` : '') + ` · ${t(mode === 'saver' ? 'pwSaver' : mode === 'gaming' ? 'pwGaming' : 'pwBalanced')}`;
}

function renderBadge(list) {
  const b = items.bell.querySelector('.badge');
  const n = list.filter((x) => !x.ongoing).length;
  b.textContent = n > 99 ? '99+' : n || '';
  b.style.display = n ? '' : 'none';
  if (notifPanel && notifPanel.classList.contains('open')) renderNotifications();
}

function renderApps() {
  const wm = wmRef;
  const host = items.apps;
  if (!host) return;
  if (!state.serial) {
    host.innerHTML = '';
    return;
  }
  const pinned = (state.settings.pinnedTaskbar || []).filter((p) => appByPkg(p));
  const streamWins = wm.windows.filter((w) => !w.closed);
  const list = [];
  for (const pkg of pinned) list.push({ pkg, app: appByPkg(pkg), wins: streamWins.filter((w) => w.pkg === pkg) });
  for (const w of streamWins) {
    if (w.pkg && pinned.includes(w.pkg)) continue;
    list.push({ pkg: w.pkg, app: w.pkg ? appByPkg(w.pkg) : null, wins: [w] });
  }
  host.innerHTML = '';
  for (const it of list) {
    const b = document.createElement('button');
    const running = it.wins.length > 0;
    const focused = it.wins.some((w) => w === wm.focused && !w.minimized);
    b.className = `tb-app${running ? ' running' : ''}${focused ? ' focused' : ''}`;
    const title = it.app ? it.app.name : it.wins[0].title;
    b.title = title;
    b.innerHTML = `<div class="tb-app-ico">${it.app ? appIconHtml(it.app) : it.wins[0].iconHtml || fallbackIcon('__mirror__')}</div><i class="dot"></i>`;
    b.onclick = () => {
      if (editing) return;
      if (!running) return C.openApp(it.pkg);
      const w = it.wins[0];
      if (w === wm.focused && !w.minimized) wm.minimize(w);
      else wm.focus(w);
    };
    b.oncontextmenu = (e) => {
      e.preventDefault();
      if (it.app) appContextMenu(e.clientX, e.clientY, it.app);
      else contextMenu(e.clientX, e.clientY, [{ label: t('close'), icon: icon('close', 16), action: () => it.wins.forEach((w) => wm.close(w)) }]);
    };
    host.appendChild(b);
  }
}

// ------------------------------------------------------------------ notifications panel
function timeAgo(ms) {
  if (!ms) return '';
  const s = Math.max(0, (Date.now() - ms) / 1000);
  const rtf = new Intl.RelativeTimeFormat(getLang(), { numeric: 'auto', style: 'short' });
  if (s < 60) return rtf.format(-Math.round(s), 'second');
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  return rtf.format(-Math.round(s / 86400), 'day');
}

export function toggleNotifications(force) {
  if (!notifPanel) {
    notifPanel = document.createElement('div');
    notifPanel.className = 'side-panel glass';
    document.getElementById('app').appendChild(notifPanel);
  }
  const open = force ?? !notifPanel.classList.contains('open');
  notifPanel.classList.toggle('open', open);
  if (open) {
    renderNotifications();
    C.pollNotifications();
  }
}

function renderNotifications() {
  const list = state.notifications;
  notifPanel.innerHTML = `
    <div class="sp-head"><h3>${t('notifications')}</h3>
      <button class="icon-btn" data-a="refresh" title="${t('refresh')}">${icon('refresh', 16)}</button>
      <button class="icon-btn" data-a="clear" title="${t('clearAll')}">${icon('trash', 16)}</button>
      <button class="icon-btn" data-a="close" title="${t('close')}">${icon('close', 16)}</button></div>
    <div class="sp-list">${list.length ? '' : `<div class="sp-empty">${icon('bell', 34)}<p>${t('noNotifications')}</p></div>`}</div>`;
  const host = notifPanel.querySelector('.sp-list');
  for (const n of list) {
    const app = appByPkg(n.pkg) || { pkg: n.pkg, name: n.pkg.split('.').pop() };
    const card = document.createElement('div');
    card.className = 'notif';
    card.innerHTML = `<div class="notif-ico">${appIconHtml(app)}</div>
      <div class="notif-body"><div class="notif-top"><span class="notif-app">${escapeHtml(app.name)}</span><span class="notif-time">${escapeHtml(timeAgo(n.when))}</span></div>
      <div class="notif-title">${escapeHtml(n.title)}</div><div class="notif-text">${escapeHtml(n.text)}</div></div>
      <button class="notif-x" title="${t('close')}">${icon('close', 14)}</button>`;
    card.onclick = (e) => {
      if (e.target.closest('.notif-x')) {
        state.dismissed.add(n.key + '|' + n.when);
        state.notifications = state.notifications.filter((x) => x !== n);
        emit('notifications', state.notifications);
        return;
      }
      toggleNotifications(false);
      C.openApp(n.pkg);
    };
    host.appendChild(card);
  }
  notifPanel.querySelector('[data-a=refresh]').onclick = () => C.pollNotifications();
  notifPanel.querySelector('[data-a=close]').onclick = () => toggleNotifications(false);
  notifPanel.querySelector('[data-a=clear]').onclick = () => {
    for (const n of state.notifications) state.dismissed.add(n.key + '|' + n.when);
    state.notifications = [];
    emit('notifications', []);
  };
}

// ------------------------------------------------------------------ device popup
let devicePop = null;

function toggleDevicePop(anchor) {
  if (devicePop) {
    closePopover(devicePop);
    return;
  }
  const d = state.device || {};
  const b = state.battery || {};
  const cur = state.devices.find((x) => x.serial === state.serial) || {};
  devicePop = document.createElement('div');
  devicePop.className = 'device-pop tb-pop glass';
  devicePop.innerHTML = `
    <div class="dp-head">${icon(d.isTv ? 'monitor' : 'phone', 28)}<div><b>${escapeHtml((d.manufacturer || '') + ' ' + (d.model || ''))}</b>
      <span>Android ${escapeHtml(d.android || '?')} · ${escapeHtml(cur.transport === 'wifi' ? 'Wi-Fi' : 'USB')}${b.level != null ? ' · ' + b.level + '%' : ''}</span></div></div>
    <button class="dp-item" data-a="mirror">${icon('phone', 16)}<span>${t('phoneScreen')}</span></button>
    ${cur.transport === 'usb' ? `<button class="dp-item" data-a="wifi">${icon('wifi', 16)}<span>${t('toWifi')}</span></button>` : ''}
    <button class="dp-item" data-a="refresh">${icon('refresh', 16)}<span>${t('refresh')} · ${t('apps')}</span></button>
    <button class="dp-item" data-a="switch">${icon('usb', 16)}<span>${t('switchDevice')}</span></button>
    ${cur.transport === 'wifi' ? `<button class="dp-item danger" data-a="disconnect">${icon('unplug', 16)}<span>${t('disconnect')}</span></button>` : ''}`;
  anchorPopover(devicePop, anchor, () => (devicePop = null));
  devicePop.querySelectorAll('[data-a]').forEach((btn) => (btn.onclick = async () => {
    const a = btn.dataset.a;
    closePopover(devicePop);
    if (a === 'mirror') C.openMirror();
    else if (a === 'refresh') C.loadApps(true);
    else if (a === 'switch') emit('show-connect');
    else if (a === 'disconnect') {
      await dd.invoke('device:disconnect', state.serial).catch(() => {});
      C.deselectDevice();
      emit('show-connect');
    } else if (a === 'wifi') {
      try {
        const r2 = await dd.invoke('device:tcpip', state.serial);
        toast(t('toWifiDone', r2.serial), 'ok', 6000);
        await C.refreshDevices();
        await C.selectDevice(r2.serial);
      } catch (e) {
        toast(e.message, 'error');
      }
    }
  }));
}
