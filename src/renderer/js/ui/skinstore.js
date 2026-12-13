// Skin Store window: discover, preview, install, apply, update and remove skins and wallpaper packs.
// All the work (downloads, checks, files) happens in the main process; this file only shows it.
import { state, emit } from '../store.js';
import { t, getLang } from '../i18n.js';
import { icon, escapeHtml, escapeAttr } from '../icons.js';
import { dd } from '../bridge.js';
import { windowManager } from '../controller.js';
import { applyTheme, loc } from '../theme.js';
import { toast, confirmDialog } from './toast.js';
import { startTrial } from './trial.js';

const CATS = ['windows', 'macos', 'gaming', 'minimal', 'futuristic'];
const GUIDE_URL = 'https://github.com/zuhiree/-TT-DESK/blob/main/SKINS.md';

let win = null;
let root = null;
let data = { skins: [], external: [], sources: [], entitlement: null };
let installed = { skins: [], hasBackup: false };
let view = 'discover';
let detailId = null;
let query = '';
let tier = 'all';
let loading = false;
let loadError = null;
const busy = new Map(); // id -> progress text
let offProgress = null;

const L = (v) => loc(v, getLang());
const esc = escapeHtml;

// "[code] detail" from the main process -> a sentence in the user's language
export function skinErrorText(err) {
  const msg = String((err && err.message) || err || '');
  const m = /\[([a-z-]+)\]\s*(.*)$/.exec(msg);
  if (!m) return msg;
  const key = `skErr_${m[1]}`;
  const text = t(key);
  return text === key ? m[2] : getLang() === 'en' ? `${text} (${m[2]})` : text;
}

// Applies what the main process returned after apply / restore / remove / install
export function useSkinState(r) {
  if (!r) return;
  if (r.settings) state.settings = r.settings;
  if (r.active) {
    state.skinActive = r.active;
    applyTheme(r.active.skin);
  }
  emit('settings', state.settings);
  emit('skin-changed', r.active);
}

// At start-up: a skin installed before an update keeps its old look until it is updated. Official
// free skins are updated at once (same checks as any install: HTTPS, SHA-256, validation) and
// applied again if in use; skins from other catalogs are offered in a toast.
async function updateSkins(list) {
  for (const s of list) {
    const r = await dd.invoke('skins:install', s.id);
    if (r && r.reapply) useSkinState(r);
  }
}

export async function checkSkinUpdates() {
  let updates = [];
  try {
    const [cat, inst] = await Promise.all([dd.invoke('skins:catalog', false), dd.invoke('skins:installed')]);
    const ids = new Set((inst && inst.skins ? inst.skins : []).map((r) => r.id));
    updates = (cat && cat.skins ? cat.skins : []).filter((s) => s.updateAvailable && ids.has(s.id) && !s.locked && s.compatible);
  } catch {
    return; // offline or no catalog: try next time
  }
  if (!updates.length) return;
  const official = updates.filter((s) => s.provider && s.provider.official && s.tier !== 'pro');
  const others = updates.filter((s) => !official.includes(s));
  if (official.length) {
    try {
      await updateSkins(official);
      toast(t('skAutoUpdated', official.map((s) => `${L(s.name)} ${s.version}`).join(', ')), 'ok', 6000);
    } catch (e) {
      toast(skinErrorText(e), 'error', 7000);
    }
  }
  if (others.length) {
    const names = others.map((s) => L(s.name)).join(', ');
    toast(t('skUpdatesReady', names), 'ok', 20000, {
      label: t('skUpdateAll'),
      onClick: async () => {
        try {
          await updateSkins(others);
          toast(t('skUpdatedToast', names), 'ok', 3000);
        } catch (e) {
          toast(skinErrorText(e), 'error', 7000);
        }
      },
    });
  }
}

export function openSkinStore(startView = 'discover') {
  const wm = windowManager();
  if (win && !win.closed) {
    wm.focus(win);
    go(startView);
    return;
  }
  const content = document.createElement('div');
  content.className = 'skins';
  content.innerHTML = `
    <nav class="sk-nav">
      <div class="sk-brand"><span class="sk-brand-ico">${icon('palette', 18)}</span><b>${t('skinStore')}</b></div>
      <button data-view="discover">${icon('sparkle', 17)}<span>${t('skDiscover')}</span></button>
      <div class="sk-nav-h">${t('skCategories')}</div>
      ${CATS.map((c) => `<button data-view="cat:${c}"><span class="sk-dot sk-dot-${c}"></span><span>${t('cat_' + c)}</span></button>`).join('')}
      <div class="sk-nav-h">${t('skLibrary')}</div>
      <button data-view="wallpapers">${icon('image', 17)}<span>${t('skWallpapers')}</span></button>
      <button data-view="installed">${icon('check', 17)}<span>${t('skInstalled')}</span><span class="sk-count"></span></button>
      <button data-view="sources">${icon('link', 17)}<span>${t('skSources')}</span></button>
    </nav>
    <section class="sk-main">
      <header class="sk-top">
        <label class="sk-search">${icon('search', 16)}<input type="search" spellcheck="false" autocomplete="off" placeholder="${escapeAttr(t('skSearch'))}"></label>
        <div class="sk-tiers" role="tablist">
          ${['all', 'free', 'pro'].map((k) => `<button role="tab" data-tier="${k}">${t(k === 'all' ? 'skAll' : k === 'free' ? 'skFree' : 'skPro')}</button>`).join('')}
        </div>
        <button class="sk-iconbtn b-refresh" title="${escapeAttr(t('skRefresh'))}">${icon('refresh', 17)}</button>
      </header>
      <div class="sk-notice"></div>
      <div class="sk-content"></div>
    </section>`;
  win = wm.create({
    title: t('skinStore'),
    iconHtml: `<div class="app-tile" style="background:linear-gradient(140deg,#ff7a59,#b04cff)">${icon('palette', 16)}</div>`,
    width: 1040,
    height: 660,
    content,
    kind: 'skins',
    className: 'dwin-skins',
    minW: 760,
    minH: 480,
  });
  root = content;
  win.onClose = () => {
    win = null;
    root = null;
    if (offProgress) offProgress();
    offProgress = null;
  };
  root.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => go(b.dataset.view)));
  root.querySelectorAll('[data-tier]').forEach((b) => (b.onclick = () => {
    tier = b.dataset.tier;
    render();
  }));
  const input = root.querySelector('.sk-search input');
  input.addEventListener('input', () => {
    query = input.value.trim().toLowerCase();
    if (detailId) detailId = null;
    render();
  });
  root.querySelector('.b-refresh').onclick = () => load(true);
  offProgress = dd.on('skins:progress', onProgress);
  go(startView);
  load(false);
}

function go(v) {
  view = v || 'discover';
  detailId = null;
  render();
  const c = root && root.querySelector('.sk-content');
  if (c) c.scrollTop = 0;
}

async function load(force) {
  loading = true;
  loadError = null;
  render();
  const [cat, inst] = await Promise.allSettled([dd.invoke('skins:catalog', force), dd.invoke('skins:installed')]);
  if (cat.status === 'fulfilled') data = cat.value;
  else loadError = skinErrorText(cat.reason);
  if (inst.status === 'fulfilled') installed = inst.value;
  loading = false;
  render();
}

async function refreshInstalled() {
  installed = await dd.invoke('skins:installed').catch(() => installed);
  const cat = await dd.invoke('skins:catalog', false).catch(() => null);
  if (cat) data = cat;
  render();
}

function onProgress(p) {
  if (!p || !p.id) return;
  let text = t('skChecking');
  if (p.phase === 'download') text = p.total ? t('skDownloading', Math.min(100, Math.round((p.received / p.total) * 100))) : t('skDownloading', '…');
  else if (p.phase === 'install') text = t('skInstalling');
  busy.set(p.id, text);
  if (!root) return;
  root.querySelectorAll(`[data-act][data-id="${CSS.escape(p.id)}"]`).forEach((b) => {
    b.textContent = text;
    b.disabled = true;
  });
}

// ------------------------------------------------------------------------------------------ data helpers
function matches(s) {
  if (tier !== 'all' && s.tier !== tier) return false;
  if (!query) return true;
  const hay = [L(s.name), s.name.en, s.name.ar, L(s.description), s.author.name, s.category, t('cat_' + s.category), ...(s.tags || [])].join(' ').toLowerCase();
  return hay.includes(query);
}

function installedRec(id) {
  return installed.skins.find((r) => r.id === id) || null;
}

function isActive(s) {
  const st = state.settings || {};
  if (s.type === 'wallpapers') return st.wallpaper === 'skin' && st.skinWallpaper && st.skinWallpaper.id === s.id;
  return st.skin === s.id;
}

// The one button a skin shows, depending on its state
function action(s) {
  const rec = installedRec(s.id);
  if (busy.has(s.id)) return { label: busy.get(s.id), act: 'busy', cls: '', disabled: true };
  if (!rec && s.locked) return { label: t('skLocked'), act: 'locked', cls: 'locked', ico: 'lock' };
  if (!rec && !s.compatible) return { label: t('skNeeds', s.minAppVersion), act: 'none', cls: '', disabled: true };
  if (!rec) return { label: t('skInstall'), act: 'install', cls: 'primary', ico: 'download' };
  if (s.updateAvailable) return { label: t('skUpdate'), act: 'update', cls: 'primary', ico: 'refresh' };
  if (s.type === 'wallpapers') return { label: t('skPickWallpaper'), act: 'open', cls: '' };
  if (isActive(s)) return { label: t('skApplied'), act: 'none', cls: 'done', ico: 'check', disabled: true };
  return { label: t('skApply'), act: 'apply', cls: 'primary' };
}

// A skin (not a wallpaper pack) the user may download or has installed, and is not using now
function canPreview(s) {
  if (s.type !== 'skin' || busy.has(s.id) || isActive(s)) return false;
  return !!installedRec(s.id) || (!s.locked && s.compatible);
}

function actionButton(s, extraCls = '') {
  const a = action(s);
  return `<button class="sk-btn ${a.cls} ${extraCls}" data-act="${a.act}" data-id="${escapeAttr(s.id)}" ${a.disabled ? 'disabled' : ''}>${a.ico ? icon(a.ico, 15) : ''}<span>${esc(a.label)}</span></button>`;
}

function tierBadge(s) {
  return `<span class="sk-badge ${s.tier === 'pro' ? 'pro' : 'free'}">${s.tier === 'pro' ? icon('star', 11) + t('skPro') : t('skFree')}</span>`;
}

function card(s) {
  const rec = installedRec(s.id);
  const flags = [
    !s.provider.official ? `<span class="sk-flag community">${t('skUnverified')}</span>` : '',
    isActive(s) ? `<span class="sk-flag active">${icon('check', 11)}${t('skApplied')}</span>` : rec ? `<span class="sk-flag">${t('skInstalled')}</span>` : '',
    s.updateAvailable ? `<span class="sk-flag update">${t('skUpdateAvailable')}</span>` : '',
  ].join('');
  return `<article class="sk-card${s.locked && !rec ? ' is-locked' : ''}" data-open="${escapeAttr(s.id)}" tabindex="0">
      <div class="sk-thumb"><img src="${escapeAttr(s.previewUrl)}" alt="" loading="lazy" draggable="false">${tierBadge(s)}${s.locked && !rec ? `<span class="sk-lock">${icon('lock', 22)}</span>` : ''}</div>
      <div class="sk-card-body">
        <div class="sk-card-title"><b>${esc(L(s.name))}</b><div class="sk-flags">${flags}</div></div>
        <div class="sk-meta">${esc(s.author.name)} · ${esc(s.type === 'wallpapers' ? t('skWallpaperPack') : t('cat_' + s.category))}</div>
        <div class="sk-card-actions">${actionButton(s)}</div>
      </div>
    </article>`;
}

function grid(list) {
  return list.length ? `<div class="sk-grid">${list.map(card).join('')}</div>` : `<div class="sk-empty">${icon('search', 26)}<p>${t('skNothing')}</p></div>`;
}

// ------------------------------------------------------------------------------------------ views
function render() {
  if (!root) return;
  root.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  root.querySelectorAll('[data-tier]').forEach((b) => b.classList.toggle('active', b.dataset.tier === tier));
  const count = installed.skins.length;
  root.querySelector('.sk-count').textContent = count ? String(count) : '';
  root.querySelector('.sk-tiers').style.visibility = ['installed', 'sources'].includes(view) && !detailId ? 'hidden' : '';
  renderNotice();
  const c = root.querySelector('.sk-content');
  if (loading && !data.skins.length) {
    c.innerHTML = `<div class="sk-loading"><div class="spinner"></div></div>`;
    return;
  }
  if (detailId) c.innerHTML = detailHtml(detailId);
  else if (view === 'installed') c.innerHTML = installedHtml();
  else if (view === 'sources') c.innerHTML = sourcesHtml();
  else if (view === 'wallpapers') c.innerHTML = wallpapersHtml();
  else if (view.startsWith('cat:')) c.innerHTML = categoryHtml(view.slice(4));
  else c.innerHTML = discoverHtml();
  bind(c);
  if (detailId) loadDetailWallpapers(detailId);
}

function renderNotice() {
  const n = root.querySelector('.sk-notice');
  const off = (data.sources || []).find((s) => s.official);
  let html = '';
  if (loadError) html = `<div class="sk-note err">${icon('info', 16)}<span>${esc(t('skCatalogError'))} ${esc(loadError)}</span></div>`;
  else if (off && off.state === 'cached') html = `<div class="sk-note">${icon('info', 16)}<span>${t('skOffline')}</span></div>`;
  else if (off && off.state === 'bundled') html = `<div class="sk-note">${icon('info', 16)}<span>${t('skBundled')}</span></div>`;
  else if (off && off.state === 'error') html = `<div class="sk-note err">${icon('info', 16)}<span>${t('skCatalogError')}</span></div>`;
  n.innerHTML = html;
}

function discoverHtml() {
  const skins = data.skins.filter((s) => s.type === 'skin');
  if (query || tier !== 'all') return `<h3 class="sk-h">${t('skAllSkins')}</h3>${grid(data.skins.filter(matches))}`;
  const featured = skins.filter((s) => s.featured);
  const hero = featured[0] || skins[0];
  let html = '';
  if (hero) {
    html += `<div class="sk-hero" data-open="${escapeAttr(hero.id)}">
        <img src="${escapeAttr(hero.previewUrl)}" alt="" draggable="false">
        <div class="sk-hero-text">
          <span class="sk-kicker">${icon('star', 13)}${t('skFeatured')}</span>
          <h2>${esc(L(hero.name))}</h2>
          <p>${esc(L(hero.description))}</p>
          <div class="sk-hero-actions">${actionButton(hero, 'big')}<button class="sk-btn ghost big" data-open="${escapeAttr(hero.id)}">${t('skPreview')}</button></div>
        </div>
      </div>`;
  }
  const rest = featured.filter((s) => s !== hero);
  if (rest.length) html += `<h3 class="sk-h">${t('skFeatured')}</h3>${grid(rest)}`;
  html += `<h3 class="sk-h">${t('skAllSkins')}</h3>${grid(skins.filter((s) => s !== hero))}`;
  const packs = data.skins.filter((s) => s.type === 'wallpapers');
  if (packs.length) html += `<h3 class="sk-h">${t('skWallpapers')}</h3>${grid(packs.slice(0, 3))}`;
  return html;
}

function categoryHtml(cat) {
  const list = data.skins.filter((s) => s.category === cat && s.type === 'skin' && matches(s));
  return `<div class="sk-cat-head sk-cat-${cat}"><h2>${t('cat_' + cat)}</h2><p>${t('catSub_' + cat)}</p></div>${grid(list)}`;
}

function wallpapersHtml() {
  const packs = data.skins.filter((s) => s.type === 'wallpapers' && matches(s));
  const links = (data.external || []).filter((l) => l.type === 'wallpapers');
  return `<h3 class="sk-h">${t('skWallpaperPacks')}</h3>${grid(packs)}
    ${links.length ? `<h3 class="sk-h">${t('skFromWeb')}</h3><p class="sk-sub">${t('skFromWebSub')}</p><div class="sk-links">${links.map(linkCard).join('')}</div>` : ''}`;
}

function linkCard(l) {
  let host = '';
  try {
    host = new URL(l.url).hostname.replace(/^www\./, '');
  } catch {
    /* ignore */
  }
  return `<button class="sk-link" data-url="${escapeAttr(l.url)}">
      <span class="sk-link-ico">${icon(l.type === 'skins' ? 'palette' : 'image', 20)}</span>
      <span class="sk-link-text"><b>${esc(L(l.name))}</b><small>${esc(L(l.description))}</small><em>${esc(host)}</em></span>
      <span class="sk-link-go">${icon('external', 16)}</span>
    </button>`;
}

function installedHtml() {
  const st = state.settings || {};
  const rows = installed.skins.map((r) => {
    const s = data.skins.find((x) => x.id === r.id);
    const thumb = s ? `<img src="${escapeAttr(s.previewUrl)}" alt="">` : `<span class="sk-row-ph">${icon('palette', 20)}</span>`;
    const active = r.type === 'wallpapers' ? st.wallpaper === 'skin' && st.skinWallpaper && st.skinWallpaper.id === r.id : st.skin === r.id;
    const update = s && s.updateAvailable;
    const main = r.type === 'wallpapers'
      ? `<button class="sk-btn" data-open="${escapeAttr(r.id)}">${t('skPickWallpaper')}</button>`
      : active ? `<button class="sk-btn done" disabled>${icon('check', 15)}<span>${t('skApplied')}</span></button>` : `<button class="sk-btn primary" data-act="apply" data-id="${escapeAttr(r.id)}">${t('skApply')}</button>`;
    return `<div class="sk-row${active ? ' active' : ''}">
        <div class="sk-row-thumb" ${s ? `data-open="${escapeAttr(r.id)}"` : ''}>${thumb}</div>
        <div class="sk-row-text"><b>${esc(L(r.name))}</b>
          <small>${esc(r.type === 'wallpapers' ? t('skWallpaperPack') : t('skTypeSkin'))} · ${t('skVersion')} ${esc(r.version)} · ${esc(r.source && r.source.name ? r.source.name : '')}${update ? ` · <span class="sk-upd">${t('skUpdateAvailable')}: ${esc(s.version)}</span>` : ''}</small></div>
        <div class="sk-row-actions">
          ${update ? `<button class="sk-btn primary" data-act="update" data-id="${escapeAttr(r.id)}">${icon('refresh', 15)}<span>${t('skUpdate')}</span></button>` : ''}
          ${main}
          <button class="sk-iconbtn danger" title="${escapeAttr(t('skRemove'))}" data-act="remove" data-id="${escapeAttr(r.id)}">${icon('trash', 16)}</button>
        </div>
      </div>`;
  });
  const isDefault = !st.skin;
  return `<div class="sk-lib-head">
      <div><h2>${t('skInstalled')}</h2><p class="sk-sub">${t('skBackupNote')}</p></div>
      <div class="sk-lib-actions">
        <button class="sk-btn" data-act="restore" ${installed.hasBackup ? '' : 'disabled'}>${icon('undo', 15)}<span>${t('skRestore')}</span></button>
        <button class="sk-btn" data-act="file">${icon('file', 15)}<span>${t('skInstallFile')}</span></button>
      </div>
    </div>
    <div class="sk-rows">
      <div class="sk-row${isDefault ? ' active' : ''}">
        <div class="sk-row-thumb"><span class="sk-row-ph default">${icon('home', 20)}</span></div>
        <div class="sk-row-text"><b>${t('skDefaultLook')}</b><small>${t('skDefaultSub')}</small></div>
        <div class="sk-row-actions">${isDefault ? `<button class="sk-btn done" disabled>${icon('check', 15)}<span>${t('skApplied')}</span></button>` : `<button class="sk-btn" data-act="default">${t('skUseDefault')}</button>`}</div>
      </div>
      ${rows.join('')}
    </div>
    ${installed.skins.length ? '' : `<div class="sk-empty small"><p>${t('skNoInstalled')}</p></div>`}`;
}

function sourcesHtml() {
  const stateLabel = (s) => ({ online: t('skStateOnline'), cached: t('skStateCached'), bundled: t('skStateBundled'), error: t('skStateError') }[s.state] || s.state);
  const srcCard = (s, removable) => `<div class="sk-src ${s.state}">
      <div class="sk-src-ico">${icon(s.official ? 'star' : 'link', 18)}</div>
      <div class="sk-src-text"><b>${esc(s.name || t('skOfficial'))}</b>
        <small>${esc(s.url || '')}</small>
        <small><span class="sk-state">${esc(stateLabel(s))}</span> · ${t('skSkinsCount', s.count)}${s.updated ? ` · ${esc(s.updated)}` : ''}</small>
        ${s.rejected && s.rejected.length ? `<small class="sk-warn">${t('skRejected', s.rejected.length)}</small>` : ''}</div>
      ${removable ? `<button class="sk-iconbtn danger" title="${escapeAttr(t('skRemove'))}" data-act="remove-source" data-url="${escapeAttr(s.url)}">${icon('trash', 16)}</button>` : ''}
    </div>`;
  const off = (data.sources || []).filter((s) => s.official);
  const com = (data.sources || []).filter((s) => !s.official);
  const links = (data.external || []).filter((l) => l.type === 'skins');
  return `<h3 class="sk-h">${t('skOfficial')}</h3>${off.map((s) => srcCard(s, false)).join('')}
    <h3 class="sk-h">${t('skCommunity')}</h3><p class="sk-sub">${t('skCommunitySub')}</p>
    ${com.map((s) => srcCard(s, true)).join('')}
    <form class="sk-add"><input type="url" required placeholder="https://raw.githubusercontent.com/…/catalog.json" spellcheck="false"><button class="sk-btn primary" type="submit">${icon('plus', 15)}<span>${t('skAddSource')}</span></button></form>
    ${links.length ? `<h3 class="sk-h">${t('skExternalSkins')}</h3><div class="sk-links">${links.map(linkCard).join('')}</div>` : ''}
    <h3 class="sk-h">${t('skCreators')}</h3>
    <div class="sk-links">${linkCard({ type: 'skins', url: GUIDE_URL, name: { en: t('skPublish') }, description: { en: t('skPublishSub') } })}</div>`;
}

function fmtSize(n) {
  if (!n) return '—';
  return n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

function detailHtml(id) {
  const s = data.skins.find((x) => x.id === id);
  if (!s) return `<div class="sk-empty"><p>${t('skNothing')}</p></div>`;
  const rec = installedRec(id);
  const facts = [
    [t('skAuthor'), s.author.url ? `<a href="#" data-url="${escapeAttr(s.author.url)}">${esc(s.author.name)}</a>` : esc(s.author.name)],
    [t('skVersion'), esc(s.version) + (rec && rec.version !== s.version ? ` <small class="muted">(${t('skInstalled')}: ${esc(rec.version)})</small>` : '')],
    [t('skType'), esc(s.type === 'wallpapers' ? t('skWallpaperPack') : t('skTypeSkin'))],
    [t('skCategory'), esc(t('cat_' + s.category))],
    [t('skSize'), esc(fmtSize(s.size))],
    [t('skLicense'), s.license.url ? `<a href="#" data-url="${escapeAttr(s.license.url)}">${esc(s.license.name)}</a>` : esc(s.license.name)],
    [t('skSource'), (s.source.url ? `<a href="#" data-url="${escapeAttr(s.source.url)}">${esc(s.source.name || s.provider.name)}</a>` : esc(s.source.name || s.provider.name)) + (s.provider.official ? '' : ` <span class="sk-flag community">${t('skUnverified')}</span>`)],
    [t('skRequires'), `TT Desk ${esc(s.minAppVersion)}+`],
  ];
  return `<div class="sk-detail">
      <button class="sk-back" data-back>${icon('back', 16)}<span>${t('skBack')}</span></button>
      <div class="sk-detail-grid">
        <div class="sk-detail-media">
          <div class="sk-detail-img"><img src="${escapeAttr(s.previewUrl)}" alt="" draggable="false">${tierBadge(s)}</div>
          <div class="sk-detail-walls"></div>
        </div>
        <div class="sk-detail-info">
          <h2>${esc(L(s.name))}</h2>
          <p class="sk-desc">${esc(L(s.description))}</p>
          ${s.tags && s.tags.length ? `<div class="sk-tags">${s.tags.map((x) => `<span>#${esc(x)}</span>`).join('')}</div>` : ''}
          <div class="sk-detail-actions">${actionButton(s, 'big')}${canPreview(s) ? `<button class="sk-btn big ghost" data-act="preview" data-id="${escapeAttr(s.id)}">${icon('eye', 15)}<span>${t('skTry')}</span></button>` : ''}${rec ? `<button class="sk-btn big ghost" data-act="remove" data-id="${escapeAttr(s.id)}">${icon('trash', 15)}<span>${t('skRemove')}</span></button>` : ''}</div>
          ${s.locked && !rec ? `<div class="sk-pro">${icon('lock', 18)}<div><b>${t('skProTitle')}</b><p>${t('skProText')}</p></div></div>` : ''}
          <dl class="sk-facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
        </div>
      </div>
    </div>`;
}

// Installed skins and packs list their wallpapers so one can be chosen
async function loadDetailWallpapers(id) {
  if (!installedRec(id)) return;
  const box = root && root.querySelector('.sk-detail-walls');
  if (!box) return;
  const d = await dd.invoke('skins:details', id).catch(() => null);
  if (!d || detailId !== id || !root) return;
  const walls = [...(d.wallpaper ? [d.wallpaper] : []), ...d.wallpapers.filter((w) => !d.wallpaper || w.file !== d.wallpaper.file)];
  if (!walls.length) return;
  const st = state.settings || {};
  box.innerHTML = `<h4>${t('skPickWallpaper')}</h4><div class="sk-walls">${walls.map((w) => {
    const on = st.wallpaper === 'skin' && st.skinWallpaper && st.skinWallpaper.id === id && st.skinWallpaper.file === w.file;
    return `<button class="sk-wall${on ? ' active' : ''}" data-wall="${escapeAttr(w.file)}" title="${escapeAttr(L(w.name) || t('skSetWallpaper'))}"><img src="${escapeAttr(w.url)}" alt="" loading="lazy" draggable="false">${on ? `<span>${icon('check', 14)}</span>` : ''}</button>`;
  }).join('')}</div>`;
  box.querySelectorAll('[data-wall]').forEach((b) => (b.onclick = () => run(async () => {
    useSkinState(await dd.invoke('skins:apply-wallpaper', id, b.dataset.wall));
    toast(t('skWallpaperSet'), 'ok', 1800);
    render();
  })));
}

// ------------------------------------------------------------------------------------------ actions
function bind(c) {
  c.querySelectorAll('[data-open]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-act]')) return;
      detailId = el.dataset.open;
      render();
      c.scrollTop = 0;
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target === el) el.click();
    });
  });
  c.querySelectorAll('[data-back]').forEach((b) => (b.onclick = () => {
    detailId = null;
    render();
  }));
  c.querySelectorAll('[data-url]').forEach((el) => (el.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dd.invoke('shell:external', el.dataset.url);
  }));
  c.querySelectorAll('[data-act]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    doAction(b.dataset.act, b.dataset.id, b);
  }));
  const form = c.querySelector('.sk-add');
  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();
      const input = form.querySelector('input');
      run(async () => {
        await dd.invoke('skins:add-source', input.value);
        toast(t('skSourceAdded'), 'ok', 2000);
        await load(true);
      });
    };
  }
}

async function run(fn) {
  try {
    await fn();
  } catch (e) {
    toast(skinErrorText(e), 'error', 7000);
  }
}

async function install(id) {
  const s = data.skins.find((x) => x.id === id);
  const wasInstalled = !!installedRec(id);
  busy.set(id, t('skChecking'));
  render();
  try {
    const r = await dd.invoke('skins:install', id);
    if (r.reapply) useSkinState(r);
    toast(t(wasInstalled ? 'skUpdatedToast' : 'skInstalledToast', L(s ? s.name : { en: id })), 'ok', 2500);
    busy.delete(id);
    await refreshInstalled();
    if (s && s.type === 'wallpapers' && !wasInstalled) {
      detailId = id;
      render();
    }
  } finally {
    busy.delete(id);
    render();
  }
}

// Try the skin on the desktop: the store steps aside while the preview runs, and comes back after
async function preview(id, name) {
  const wm = windowManager();
  busy.set(id, t('skChecking'));
  render();
  try {
    await startTrial(id, name, async () => {
      installed = await dd.invoke('skins:installed').catch(() => installed);
      if (win && !win.closed) wm.restore(win);
      render();
    });
    if (win && !win.closed) wm.minimize(win);
  } finally {
    busy.delete(id);
    render();
  }
}

function doAction(act, id, btn) {
  const s = data.skins.find((x) => x.id === id);
  const rec = installedRec(id);
  const name = L((s && s.name) || (rec && rec.name) || { en: id });
  if (act === 'install' || act === 'update') return run(() => install(id));
  if (act === 'preview') return run(() => preview(id, name));
  if (act === 'locked') {
    detailId = id;
    return render();
  }
  if (act === 'open') {
    detailId = id;
    return render();
  }
  if (act === 'apply') {
    return run(async () => {
      useSkinState(await dd.invoke('skins:apply', id));
      installed = await dd.invoke('skins:installed').catch(() => installed);
      toast(t('skAppliedToast', name), 'ok', 2200);
      render();
    });
  }
  if (act === 'default') {
    return run(async () => {
      useSkinState(await dd.invoke('skins:default'));
      installed = await dd.invoke('skins:installed').catch(() => installed);
      render();
    });
  }
  if (act === 'restore') {
    return run(async () => {
      useSkinState(await dd.invoke('skins:restore'));
      installed = await dd.invoke('skins:installed').catch(() => installed);
      toast(t('skRestored'), 'ok', 2200);
      render();
    });
  }
  if (act === 'remove') {
    return run(async () => {
      if (!(await confirmDialog(t('skRemoveConfirm', name), { okLabel: t('skRemove'), danger: true }))) return;
      useSkinState(await dd.invoke('skins:remove', id));
      toast(t('skRemovedToast', name), 'ok', 2200);
      detailId = null;
      await refreshInstalled();
    });
  }
  if (act === 'file') {
    return run(async () => {
      const r = await dd.invoke('skins:install-file');
      if (!r) return;
      toast(t('skInstalledToast', L(r.record.name)), 'ok', 2500);
      await refreshInstalled();
    });
  }
  if (act === 'remove-source') {
    const url = btn.dataset.url;
    return run(async () => {
      await dd.invoke('skins:remove-source', url);
      await load(true);
    });
  }
  return null;
}
