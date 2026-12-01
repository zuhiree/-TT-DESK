// First screen: connect a device (USB / Wi-Fi / pairing), components status, demo mode.
import { state, on, emit } from '../store.js';
import { t } from '../i18n.js';
import { icon, escapeHtml } from '../icons.js';
import { dd, enableDemo, isDemo } from '../bridge.js';
import { toast } from './toast.js';
import * as C from '../controller.js';
import { supportButton } from './support.js';

let el;

export function initConnect(root) {
  el = document.createElement('div');
  el.className = 'connect';
  el.innerHTML = `
    <div class="connect-card glass">
      <button class="connect-close icon-btn" title="${t('close')}">${icon('close', 18)}</button>
      <div class="connect-brand">
        <img src="assets/logo.svg" class="brand-logo" alt="">
        <div><h1>${t('appName')}</h1><p>${t('tagline')}</p></div>
      </div>
      <div class="connect-cols">
        <div class="connect-col">
          <h2>${t('connectTitle')}</h2>
          <p class="muted">${t('connectSub')}</p>
          <ol class="steps"><li>${t('step1')}</li><li>${t('step2')}</li><li>${t('step3')}</li></ol>
          <p class="note">${icon('info', 15)}<span>${t('androidOnly')}</span></p>
          ${dd.platform === 'win32' ? `<p class="note">${icon('usb', 15)}<span>${t('winDriver')}</span></p>` : ''}
          <h3>${t('components')}</h3>
          <div class="components"></div>
        </div>
        <div class="connect-col">
          <h3>${t('devices')}</h3>
          <div class="device-list"></div>
          <h3>${t('wifiTitle')}</h3>
          <div class="wifi-box">
            <label>${t('wifiConnect')}</label>
            <div class="row"><input class="in-connect" placeholder="${t('wifiConnectHint')}" spellcheck="false"><button class="btn btn-primary b-connect">${t('connectBtn')}</button></div>
            <label>${t('wifiPair')}</label>
            <p class="muted small">${t('wifiPairHint')}</p>
            <div class="row"><input class="in-pair-addr" placeholder="${t('pairAddress')}" spellcheck="false"><input class="in-pair-code" placeholder="${t('pairCode')}" maxlength="6" inputmode="numeric"><button class="btn b-pair">${t('pairBtn')}</button></div>
          </div>
          <button class="link-btn b-demo">${icon('sparkle', 14)} ${t('demo')}</button>
        </div>
      </div>
      <div class="connect-foot"><span>${t('by')}</span></div>
    </div>`;
  root.appendChild(el);
  el.querySelector('.connect-foot').appendChild(supportButton('pill-small'));
  el.querySelector('.b-connect').onclick = async () => {
    const v = el.querySelector('.in-connect').value.trim();
    if (!v) return;
    const hp = v.includes(':') ? v : `${v}:5555`;
    const r = await dd.invoke('device:connect', hp).catch((e) => ({ ok: false, output: e.message }));
    toast(r.output || (r.ok ? 'OK' : 'error'), r.ok ? 'ok' : 'error');
    C.refreshDevices();
  };
  el.querySelector('.b-pair').onclick = async () => {
    const addr = el.querySelector('.in-pair-addr').value.trim();
    const code = el.querySelector('.in-pair-code').value.trim();
    if (!addr || !code) return;
    const r = await dd.invoke('device:pair', addr, code).catch((e) => ({ ok: false, output: e.message }));
    toast(r.output, r.ok ? 'ok' : 'error', 6000);
    if (r.ok && !r.connected) el.querySelector('.in-connect').focus();
    C.refreshDevices();
  };
  el.querySelector('.b-demo').onclick = async () => {
    enableDemo();
    state.demo = true;
    toast(t('demo'));
    const r = await C.refreshDevices();
    if (r[0]) C.selectDevice(r[0].serial).then(() => showConnect(false));
  };
  el.querySelector('.connect-close').onclick = () => state.serial && showConnect(false);
  on('devices', renderDevices);
  on('tools', () => renderComponents(el.querySelector('.components')));
  on('show-connect', () => showConnect(true));
  renderComponents(el.querySelector('.components'));
}

let lastKey = '';

export function showConnect(show) {
  lastKey = '';
  el.classList.toggle('open', show);
  el.classList.toggle('has-device', !!state.serial);
  document.body.classList.toggle('connect-open', show);
  if (show) renderDevices(state.devices);
}

function renderDevices(devices) {
  if (!el) return;
  const host = el.querySelector('.device-list');
  const key = JSON.stringify([devices, state.serial]);
  if (key === lastKey) return; // avoid re-rendering (and losing clicks) when nothing changed
  lastKey = key;
  if (!devices.length) {
    host.innerHTML = `<div class="dl-empty"><div class="pulse">${icon('usb', 26)}</div><span>${t('noDevices')}</span></div>`;
    return;
  }
  host.innerHTML = '';
  for (const d of devices) {
    const row = document.createElement('div');
    row.className = 'dl-row' + (d.serial === state.serial ? ' current' : '');
    const status = d.state === 'device' ? '' : d.state === 'unauthorized' ? t('unauthorized') : t('offline');
    row.innerHTML = `<div class="dl-ico">${icon(d.transport === 'wifi' ? 'wifi' : 'usb', 20)}</div>
      <div class="dl-info"><b>${escapeHtml(d.model || d.serial)}</b><span>${escapeHtml(d.serial)}${status ? ' · <em>' + escapeHtml(status) + '</em>' : ''}</span></div>
      <button class="btn btn-primary"${d.state !== 'device' ? ' disabled' : ''}>${t('open')}</button>`;
    row.querySelector('button').onclick = async () => {
      if (state.serial && state.serial !== d.serial) C.deselectDevice();
      try {
        await C.selectDevice(d.serial);
        showConnect(false);
      } catch (e) {
        toast(e.message, 'error');
      }
    };
    host.appendChild(row);
  }
}

export async function refreshTools(force) {
  try {
    state.tools = await dd.invoke('tools:detect', !!force);
  } catch {
    state.tools = null;
  }
  emit('tools', state.tools);
  return state.tools;
}

export function renderComponents(host) {
  if (!host) return;
  const tl = state.tools || {};
  const row = (label, ok, detail, kind, statusText) => `<div class="comp-row">
      <span class="comp-dot ${ok ? 'ok' : 'bad'}"></span>
      <div class="comp-info"><b>${escapeHtml(label)}</b><span>${escapeHtml(statusText || (ok ? t('found') : t('missing')))}${detail ? ' · ' + escapeHtml(detail) : ''}</span></div>
      <button class="btn btn-small" data-choose="${kind}">${t('choose')}</button></div>`;
  const serverText = tl.serverStatus === 'wrong-version' ? t('wrongVersion') : null;
  host.innerHTML = row(t('compAdb'), !!tl.adb, tl.adb ? `${tl.adbVersion || ''} ${tl.adb}` : '', 'adb')
    + row(t('compServer', tl.serverVersion || ''), !!tl.server, tl.server || '', 'server', serverText)
    + row(t('compScrcpy'), !!tl.scrcpy, tl.scrcpy ? `${tl.scrcpyVersion} ${tl.scrcpy}` : '', 'scrcpy')
    + ((!tl.adb || !tl.server) && !isDemo() ? `<div class="comp-actions"><button class="btn btn-primary b-download">${icon('download', 16)} ${t('download')}</button><span class="dl-progress"></span></div>` : '');
  host.querySelectorAll('[data-choose]').forEach((b) => (b.onclick = async () => {
    state.tools = await dd.invoke('tools:choose', b.dataset.choose).catch(() => state.tools);
    emit('tools', state.tools);
    C.refreshDevices();
  }));
  const dl = host.querySelector('.b-download');
  if (dl) {
    dl.onclick = async () => {
      dl.disabled = true;
      const prog = host.querySelector('.dl-progress');
      const off = dd.on('tools:progress', (p) => {
        if (p.step !== 'done') prog.textContent = t('downloading', p.step === 'adb' ? 'ADB' : 'scrcpy-server', p.percent);
      });
      try {
        const r = await dd.invoke('tools:download');
        if (r.errors && r.errors.length) toast(r.errors.join('\n'), 'error', 8000);
      } catch (e) {
        toast(e.message, 'error');
      }
      off();
      await refreshTools(true);
      C.refreshDevices();
    };
  }
}
