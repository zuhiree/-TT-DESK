// TT Desk Gaming A6a — Storage Manager page of the Gaming Center: the Android device's storage and the drives
// connected to this computer, with the console games found on them. Read-only: TT Desk never writes to, formats,
// partitions or erases a drive. Copying games to the phone is A6b.
import { state, on } from '../store.js';
import { t } from '../i18n.js';
import { icon, escapeHtml } from '../icons.js';
import { dd } from '../bridge.js';

const POLL_MS = 4000;
const CONSOLES = [['ps2', 'PS2'], ['ps3', 'PS3'], ['xbox', 'Xbox'], ['x360', 'Xbox 360']];

const st = {
  body: null,
  ctx: null,
  timer: 0,
  drives: { connected: [], missing: [] },
  listError: null,
  sig: '',
  scans: new Map(), // drive id -> { loading, data, error }
  offs: [],
};

function fmtBytes(n) {
  if (n == null) return '?';
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)} TB`;
  if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e11 ? 0 : 1)} GB`;
  return `${Math.max(1, Math.round(n / 1e6))} MB`;
}

function bar(free, total) {
  if (!total || free == null) return '';
  const used = Math.max(0, Math.min(100, Math.round(((total - free) / total) * 100)));
  return `<div class="g-st-bar"><i style="width:${used}%"></i></div>`;
}

// ctx: { header(title, sub, extra), isActive(), phone() -> { name, storage: { totalMB, freeMB } | null, counts | null }, openLibrary() }
export function mountStorage(body, ctx) {
  stopStorage();
  st.body = body;
  st.ctx = ctx;
  st.sig = '';
  body.innerHTML = `${ctx.header(t('gNavStorage'), t('gStorageSub'), `<button class="btn btn-small g-drv-refresh">${icon('refresh', 14)}${escapeHtml(t('gRescan'))}</button>`)}
    <div class="g-st-phone"></div>
    <h3 class="g-st-h">${icon('drive', 16)}${escapeHtml(t('gDrivesHere'))}</h3>
    <div class="g-st-drives"></div>
    <div class="g-st-missing"></div>
    <p class="g-legal">${icon('lock', 13)} ${escapeHtml(t('gDrivesReadOnly'))}</p>`;
  body.querySelector('.g-drv-refresh').onclick = () => poll(true);
  st.offs = ['device-selected', 'device-deselected', 'gaming-data'].map((ev) => on(ev, renderPhone));
  renderPhone();
  poll(true);
}

export function stopStorage() {
  clearTimeout(st.timer);
  st.timer = 0;
  st.offs.forEach((off) => off());
  st.offs = [];
  st.body = null;
}

function active() {
  return !!st.body && st.body.isConnected && st.ctx && st.ctx.isActive();
}

async function poll(force = false) {
  clearTimeout(st.timer);
  if (!active()) {
    stopStorage();
    return;
  }
  try {
    st.drives = await dd.invoke('drives:list');
    st.listError = null;
  } catch (e) {
    st.listError = e.message || String(e);
  }
  if (!active()) return;
  const sig = JSON.stringify([st.drives.connected.map((d) => [d.id, d.key, d.remembered && d.remembered.scannedAt]), st.drives.missing.map((m) => m.key), st.listError]);
  if (force || sig !== st.sig) {
    st.sig = sig;
    // results of drives that were unplugged are dropped
    for (const id of [...st.scans.keys()]) if (!st.drives.connected.some((d) => d.id === id)) st.scans.delete(id);
    renderDrives();
  }
  st.timer = setTimeout(() => poll(false), POLL_MS);
}

// ------------------------------------------------------------------ the phone

function renderPhone() {
  const host = st.body && st.body.querySelector('.g-st-phone');
  if (!host) return;
  const p = st.ctx.phone();
  if (!state.serial || !p) {
    host.innerHTML = `<div class="g-card-box g-st-card">${icon('phone', 18)}<div><b>${escapeHtml(t('gNoDevice'))}</b><span>${escapeHtml(t('gStoragePhoneConnect'))}</span></div></div>`;
    return;
  }
  const s = p.storage;
  const space = s && s.totalMB ? `${escapeHtml(t('gFreeOf', fmtBytes(s.freeMB * 1048576), fmtBytes(s.totalMB * 1048576)))}${bar(s.freeMB, s.totalMB)}` : `<span>${escapeHtml(t('gNotReported'))}</span>`;
  const counts = p.counts ? CONSOLES.map(([id, label]) => `${label} ${p.counts[id] || 0}`).join(' · ') : t('gStorageGamesUnknown');
  host.innerHTML = `<div class="g-card-box g-st-card"><div class="g-st-ico">${icon('phone', 20)}</div>
    <div class="g-st-main"><b>${escapeHtml(p.name)}</b><span class="g-muted g-small">${escapeHtml(t('gStoragePhone'))}</span>${space}
      <span class="g-small">${escapeHtml(t('gStorageGamesPhone', counts))}</span></div>
    <button class="btn btn-small g-st-lib">${icon('library', 14)}${escapeHtml(t('gNavLibrary'))}</button></div>`;
  host.querySelector('.g-st-lib').onclick = () => st.ctx.openLibrary();
}

// ------------------------------------------------------------------ drives

function renderDrives() {
  const host = st.body && st.body.querySelector('.g-st-drives');
  if (!host) return;
  if (st.listError) {
    host.innerHTML = `<div class="g-note">${escapeHtml(t('gDrivesFailed', st.listError))}</div>`;
  } else if (!st.drives.connected.length) {
    host.innerHTML = `<div class="g-empty g-empty-small">${icon('drive', 28)}<b>${escapeHtml(t('gDrivesNone'))}</b><span>${escapeHtml(t('gDrivesNoneHint'))}</span></div>`;
  } else {
    host.innerHTML = st.drives.connected.map(driveCard).join('');
    host.querySelectorAll('.g-drv-scan').forEach((b) => (b.onclick = () => scanDrive(b.dataset.id)));
  }
  const miss = st.body.querySelector('.g-st-missing');
  miss.innerHTML = st.drives.missing.length
    ? `<h3 class="g-st-h">${icon('unplug', 16)}${escapeHtml(t('gDrivesMissing'))}</h3>${st.drives.missing.map(missingCard).join('')}`
    : '';
  miss.querySelectorAll('.g-drv-forget').forEach((b) => (b.onclick = async () => {
    await dd.invoke('drives:forget', b.dataset.key);
    poll(true);
  }));
}

function countsLine(counts) {
  const parts = CONSOLES.filter(([id]) => counts && counts[id]).map(([id, label]) => `${label} ${counts[id]}`);
  return parts.length ? parts.join(' · ') : t('gDriveNoGames');
}

function driveCard(d) {
  const sc = st.scans.get(d.id);
  const rem = d.remembered;
  let body = '';
  if (sc && sc.loading) {
    body = `<div class="g-inline-load"><div class="spinner spinner-small"></div><span>${escapeHtml(t('gDriveScanning'))}</span></div>`;
  } else if (sc && sc.error) {
    body = `<div class="g-note">${escapeHtml(t('gDriveScanFailed', sc.error))}</div>`;
  } else if (sc && sc.data) {
    body = scanResult(sc.data);
  } else if (rem) {
    body = `<div class="g-muted g-small">${escapeHtml(t('gDriveLastChecked', new Date(rem.scannedAt).toLocaleString(), countsLine(rem.counts)))}</div>`;
  }
  const scanned = (sc && sc.data) || rem;
  return `<div class="g-card-box g-drv"><div class="g-drv-head"><div class="g-st-ico">${icon('drive', 20)}</div>
      <div class="g-st-main"><b>${escapeHtml(d.name)}</b><span class="g-muted g-small g-path">${escapeHtml(d.path)}</span>
        ${d.totalBytes ? `<span class="g-small">${escapeHtml(t('gFreeOf', fmtBytes(d.freeBytes), fmtBytes(d.totalBytes)))}</span>${bar(d.freeBytes, d.totalBytes)}` : ''}</div>
      <button class="btn btn-small${scanned ? '' : ' btn-primary'} g-drv-scan" data-id="${escapeHtml(d.id)}"${sc && sc.loading ? ' disabled' : ''}>${icon('search', 14)}${escapeHtml(scanned ? t('gFindAgain') : t('gDriveFind'))}</button></div>
    ${body}</div>`;
}

function scanResult(r) {
  const root = (r.drive && r.drive.path ? r.drive.path : '').replace(/\/+$/, '');
  const rel = (p) => (root && p.startsWith(`${root}/`) ? p.slice(root.length + 1) : p);
  const groups = CONSOLES.map(([id, label]) => {
    const list = (r.consoles && r.consoles[id]) || [];
    if (!list.length) return '';
    return `<div class="g-drv-group"><h4>${escapeHtml(t('gDriveConsoleGames', label, list.length))}</h4><div class="g-rows">${list.map((g) => `<div class="g-row">
        <div class="g-row-txt"><b>${escapeHtml(g.title)}</b><span class="g-path">${escapeHtml(rel(g.path))}</span></div>
        <span class="g-muted g-small">${escapeHtml([g.serial, g.isFolder ? t('gDriveFolder') : fmtBytes(g.size)].filter(Boolean).join(' · '))}</span></div>`).join('')}</div></div>`;
  }).join('');
  const extra = [];
  if (r.bios && r.bios.ps2 && r.bios.ps2.length) extra.push(t('gDriveBios', r.bios.ps2.length));
  if (r.firmware && r.firmware.ps3 && r.firmware.ps3.length) extra.push(t('gDrivePup', r.firmware.ps3.map((f) => f.version || '?').join(', ')));
  const none = !groups ? `<div class="g-muted">${escapeHtml(t('gDriveNoGamesFound'))}</div>` : '';
  return `${none}${groups}
    ${extra.length ? `<p class="g-muted g-small">${icon('check', 13)} ${escapeHtml(extra.join(' · '))}</p>` : ''}
    ${r.truncated ? `<div class="g-muted g-small">${escapeHtml(t('gDriveTruncated'))}</div>` : ''}
    ${groups ? `<p class="g-muted g-small">${icon('info', 13)} ${escapeHtml(t('gDriveCopyNext'))}</p>` : ''}`;
}

function missingCard(m) {
  const when = m.scannedAt ? new Date(m.scannedAt).toLocaleString() : '?';
  return `<div class="g-card-box g-drv g-drv-off"><div class="g-drv-head"><div class="g-st-ico">${icon('drive', 20)}</div>
    <div class="g-st-main"><b>${escapeHtml(m.name)}</b><span class="g-small">${escapeHtml(t('gDriveNotConnected'))}</span>
      <span class="g-muted g-small">${escapeHtml(t('gDriveLastChecked', when, countsLine(m.counts)))}</span></div>
    <button class="btn btn-small g-drv-forget" data-key="${escapeHtml(m.key)}">${escapeHtml(t('gDriveForget'))}</button></div></div>`;
}

async function scanDrive(id) {
  st.scans.set(id, { loading: true, data: null, error: null });
  renderDrives();
  try {
    const data = await dd.invoke('drives:scan', id);
    st.scans.set(id, { loading: false, data, error: null });
  } catch (e) {
    st.scans.set(id, { loading: false, data: null, error: /drive-not-connected/.test(e.message) ? t('gDriveGone') : e.message || String(e) });
  }
  if (active()) poll(true);
}
