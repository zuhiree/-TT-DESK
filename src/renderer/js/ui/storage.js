// TT Desk Gaming A6a — Storage Manager page of the Gaming Center: the Android device's storage and the drives
// connected to this computer, with the console games found on them, and copying a game to the phone with a SHA-256
// check (A6b). Drives are only read: TT Desk never writes to, formats, partitions or erases a drive.
import { state, on } from '../store.js';
import { t } from '../i18n.js';
import { icon, escapeHtml } from '../icons.js';
import { dd } from '../bridge.js';
import { toast } from './toast.js';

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
  jobs: new Map(), // copy job id -> job (from the main process)
  confirm: null, // job id whose unfinished copy the user is about to remove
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

// ctx: { header(title, sub, extra), isActive(), phone() -> { name, storage: { totalMB, freeMB } | null, counts | null },
//        openLibrary(), findOnPhone() }
export function mountStorage(body, ctx) {
  stopStorage();
  st.body = body;
  st.ctx = ctx;
  st.sig = '';
  body.innerHTML = `${ctx.header(t('gNavStorage'), t('gStorageSub'), `<button class="btn btn-small g-drv-refresh">${icon('refresh', 14)}${escapeHtml(t('gRescan'))}</button>`)}
    <div class="g-st-phone"></div>
    <div class="g-st-jobs"></div>
    <h3 class="g-st-h">${icon('drive', 16)}${escapeHtml(t('gDrivesHere'))}</h3>
    <div class="g-st-drives"></div>
    <div class="g-st-missing"></div>
    <p class="g-legal">${icon('lock', 13)} ${escapeHtml(t('gDrivesReadOnly'))}</p>`;
  body.querySelector('.g-drv-refresh').onclick = () => poll(true);
  st.offs = ['device-selected', 'device-deselected', 'gaming-data'].map((ev) => on(ev, renderPhone));
  st.offs.push(on('device-selected', renderDrives), on('device-deselected', renderDrives));
  st.offs.push(dd.on('transfer:event', onJob));
  dd.invoke('transfer:list').then((list) => {
    for (const j of list || []) st.jobs.set(j.id, j);
    renderJobs();
  }).catch(() => {});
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
    host.querySelectorAll('.g-copy').forEach((b) => (b.onclick = () => startCopy(b.dataset)));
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
    body = scanResult(sc.data, d.id);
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

function busy() {
  return [...st.jobs.values()].some((j) => j.status === 'running');
}

function scanResult(r, driveId) {
  const root = (r.drive && r.drive.path ? r.drive.path : '').replace(/\/+$/, '');
  const rel = (p) => (root && p.startsWith(`${root}/`) ? p.slice(root.length + 1) : p);
  const groups = CONSOLES.map(([id, label]) => {
    const list = (r.consoles && r.consoles[id]) || [];
    if (!list.length) return '';
    return `<div class="g-drv-group"><h4>${escapeHtml(t('gDriveConsoleGames', label, list.length))}</h4><div class="g-rows">${list.map((g) => `<div class="g-row">
        <div class="g-row-txt"><b>${escapeHtml(g.title)}</b><span class="g-path">${escapeHtml(rel(g.path))}</span></div>
        <span class="g-muted g-small">${escapeHtml([g.serial, g.isFolder ? t('gDriveFolder') : fmtBytes(g.size)].filter(Boolean).join(' · '))}</span>
        ${state.serial ? `<button class="btn btn-small g-copy" data-drive="${escapeHtml(driveId)}" data-path="${escapeHtml(g.path)}" data-console="${id}" data-folder="${g.isFolder ? '1' : ''}" data-title="${escapeHtml(g.title)}"${busy() ? ' disabled' : ''}>${icon('download', 13)}${escapeHtml(t('gCopyToPhone'))}</button>` : ''}</div>`).join('')}</div></div>`;
  }).join('');
  const extra = [];
  if (r.bios && r.bios.ps2 && r.bios.ps2.length) extra.push(t('gDriveBios', r.bios.ps2.length));
  if (r.firmware && r.firmware.ps3 && r.firmware.ps3.length) extra.push(t('gDrivePup', r.firmware.ps3.map((f) => f.version || '?').join(', ')));
  const none = !groups ? `<div class="g-muted">${escapeHtml(t('gDriveNoGamesFound'))}</div>` : '';
  return `${none}${groups}
    ${extra.length ? `<p class="g-muted g-small">${icon('check', 13)} ${escapeHtml(extra.join(' · '))}</p>` : ''}
    ${r.truncated ? `<div class="g-muted g-small">${escapeHtml(t('gDriveTruncated'))}</div>` : ''}
    ${groups && !state.serial ? `<p class="g-muted g-small">${icon('info', 13)} ${escapeHtml(t('gCopyConnect'))}</p>` : ''}`;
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

// ------------------------------------------------------------------ copying to the phone (A6b)

const CONSOLE_DIR = { ps2: 'PS2', ps3: 'PS3', xbox: 'Xbox', x360: 'Xbox360' };
const START_ERRORS = { busy: 'gCopyBusy', 'drive-not-connected': 'gDriveGone', 'outside-drive': 'gCopyRefused', 'source-missing': 'gCopySourceMissing', 'source-changed': 'gCopySourceMissing', 'bad-name': 'gCopyBadName' };

async function startCopy(data) {
  if (!state.serial) return;
  try {
    const job = await dd.invoke('transfer:start', state.serial, { driveId: data.drive, path: data.path, console: data.console, isFolder: !!data.folder, title: data.title });
    st.jobs.set(job.id, job);
    renderJobs();
    renderDrives();
  } catch (e) {
    const key = Object.keys(START_ERRORS).find((k) => String(e.message).includes(k));
    toast(key ? t(START_ERRORS[key]) : t('gCopyFailedStart', e.message), 'error', 8000);
  }
}

function onJob(job) {
  const prev = st.jobs.get(job.id);
  st.jobs.set(job.id, job);
  if (!st.body) return;
  renderJobs();
  // buttons enable again when a copy ends; the phone's game list is refreshed after a good copy
  if (prev && prev.status === 'running' && job.status !== 'running') {
    renderDrives();
    if (job.status === 'done') st.ctx.findOnPhone(false);
  }
}

function fmtEta(job) {
  if (!job.bytesPerSec || job.copiedBytes >= job.totalBytes) return '';
  const s = Math.round((job.totalBytes - job.copiedBytes) / job.bytesPerSec);
  return s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
}

function jobStatusText(j) {
  if (j.status === 'running') {
    if (j.phase === 'checking') return t('gCopyChecking');
    if (j.phase === 'copying') {
      const pct = j.totalBytes ? Math.floor((j.copiedBytes / j.totalBytes) * 100) : 0;
      return t('gCopyCopying', pct, fmtBytes(j.copiedBytes), fmtBytes(j.totalBytes), j.bytesPerSec ? `${fmtBytes(j.bytesPerSec)}/s` : '…', fmtEta(j) || '…');
    }
    if (j.phase === 'verifying') return t('gCopyVerifying');
    return t('gCopyFinishing');
  }
  if (j.status === 'done') return j.verify && j.verify.ok ? t('gCopyDone', j.verify.files || 1) : t('gCopyDoneUnverified');
  if (j.status === 'cancelled') return t('gCopyCancelled');
  const e = String(j.error || '');
  if (e === 'exists') return t('gCopyExists', j.dest);
  if (e === 'leftover') return t('gCopyLeftover', j.part);
  if (e === 'no-space') return t('gCopyNoSpace', fmtBytes(j.totalBytes), fmtBytes(j.deviceFreeBytes));
  if (e === 'drive-unplugged') return t('gCopyUnplugged');
  if (e === 'mismatch') return t('gCopyMismatch', j.verify ? (j.verify.differ || []).length + (j.verify.missing || []).length + (j.verify.extra || []).length : '?');
  return t('gCopyFailed', e.replace(/^push-failed: /, ''));
}

function renderJobs() {
  const host = st.body && st.body.querySelector('.g-st-jobs');
  if (!host) return;
  // newest first (insertion order breaks ties)
  const list = [...st.jobs.values()].map((j, i) => [j, i]).sort((a, b) => (b[0].startedAt || 0) - (a[0].startedAt || 0) || b[1] - a[1]).map(([j]) => j).slice(0, 3);
  host.innerHTML = list.map((j) => {
    const running = j.status === 'running';
    const pct = j.totalBytes ? Math.min(100, Math.floor((j.copiedBytes / j.totalBytes) * 100)) : 0;
    const tone = j.status === 'done' ? (j.verify && j.verify.ok ? 'ok' : 'warn') : running ? 'run' : 'bad';
    let actions = '';
    if (running) actions = `<button class="btn btn-small g-job-cancel" data-id="${escapeHtml(j.id)}">${escapeHtml(t('cancel'))}</button>`;
    else if (j.partLeft && st.confirm === j.id) {
      actions = `<div class="g-job-confirm"><span>${escapeHtml(t('gCopyRemoveAsk', j.part))}</span>
        <button class="btn btn-small btn-danger g-job-remove" data-id="${escapeHtml(j.id)}">${escapeHtml(t('gCopyRemoveYes'))}</button>
        <button class="btn btn-small g-job-keep">${escapeHtml(t('gCopyKeep'))}</button></div>`;
    } else if (j.partLeft) actions = `<button class="btn btn-small g-job-ask" data-id="${escapeHtml(j.id)}">${icon('trash', 13)}${escapeHtml(t('gCopyRemove'))}</button>`;
    else if (j.status === 'done') actions = `<button class="btn btn-small g-job-find">${icon('library', 13)}${escapeHtml(t('gCopyFind'))}</button>`;
    const where = j.status === 'done' ? `<span class="g-muted g-small">${escapeHtml(t('gCopyWhere', j.dest, `/sdcard/Games/${CONSOLE_DIR[j.console] || ''}`))}</span>` : '';
    return `<div class="g-card-box g-job g-job-${tone}">
      <div class="g-job-head"><b>${escapeHtml(j.title)}</b><span class="g-muted g-small g-path">${escapeHtml(j.source)} → ${escapeHtml(j.dest)}</span></div>
      ${running ? `<div class="g-st-bar g-job-bar"><i style="width:${j.phase === 'copying' ? pct : j.phase === 'checking' ? 0 : 100}%"></i></div>` : ''}
      <span class="g-job-status">${escapeHtml(jobStatusText(j))}</span>${where}
      <div class="g-job-actions">${actions}</div></div>`;
  }).join('');
  host.querySelectorAll('.g-job-cancel').forEach((b) => (b.onclick = () => dd.invoke('transfer:cancel', b.dataset.id)));
  host.querySelectorAll('.g-job-ask').forEach((b) => (b.onclick = () => {
    st.confirm = b.dataset.id;
    renderJobs();
  }));
  host.querySelectorAll('.g-job-keep').forEach((b) => (b.onclick = () => {
    st.confirm = null;
    renderJobs();
  }));
  host.querySelectorAll('.g-job-remove').forEach((b) => (b.onclick = async () => {
    st.confirm = null;
    const ok = await dd.invoke('transfer:cleanup', b.dataset.id).catch(() => false);
    if (!ok) toast(t('gCopyRemoveFailed'), 'error');
    renderJobs();
  }));
  host.querySelectorAll('.g-job-find').forEach((b) => (b.onclick = () => st.ctx.findOnPhone(true)));
}
