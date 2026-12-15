// TT Desk Gaming T07b — TT Live Studio page of the Gaming Center: stream keys saved encrypted by the operating system.
// The page can add, replace and delete keys; it never receives a saved server URL or key back from the main process
// (only platform, name, server host and dates). Going live itself comes in T08–T10.
import { t } from '../i18n.js';
import { icon, escapeHtml } from '../icons.js';
import { dd } from '../bridge.js';
import { toast } from './toast.js';

const PLATFORMS = [
  ['youtube', 'YouTube'],
  ['twitch', 'Twitch'],
  ['kick', 'Kick'],
  ['facebook', 'Facebook'],
  ['custom', null], // label from gKeysCustom
];

const st = { body: null, ctx: null, status: null, list: [], form: null, confirm: null, busy: false, error: null };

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
    <h3 class="g-st-h">${icon('lock', 16)}${escapeHtml(t('gKeysTitle'))}</h3>
    <div class="g-keys-status"></div>
    <div class="g-keys-list"></div>
    <div class="g-keys-form-host"></div>
    <p class="g-legal">${icon('lock', 13)} ${escapeHtml(t('gKeysNeverShown'))}</p>
    <p class="g-legal">${icon('broadcast', 13)} ${escapeHtml(t('gKeysNotUsedYet'))}</p>`;
  load();
}

export function stopLive() {
  st.body = null;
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
