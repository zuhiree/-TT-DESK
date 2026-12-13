// Settings window
import { state, emit } from '../store.js';
import { t } from '../i18n.js';
import { icon, escapeHtml } from '../icons.js';
import { dd } from '../bridge.js';
import { windowManager } from '../controller.js';
import { renderComponents, refreshTools } from './connect.js';
import { toast } from './toast.js';
import { skinHasVariants, reducedTransparency } from '../theme.js';

let win = null;

const TABS = [
  ['general', 'gear'], ['windowsTab', 'screen'], ['videoTab', 'speaker'], ['deviceTab', 'phone'], ['componentsTab', 'download'], ['about', 'info'],
];

export function openSettings(tab = 'general') {
  const wm = windowManager();
  if (win && !win.closed) {
    wm.focus(win);
    showTab(tab);
    return;
  }
  const content = document.createElement('div');
  content.className = 'settings';
  content.innerHTML = `<nav class="set-nav">${TABS.map(([k, ic]) => `<button data-tab="${k}">${icon(ic, 17)}<span>${t(k === 'general' ? 'general' : k)}</span></button>`).join('')}</nav><section class="set-body"></section>`;
  win = wm.create({
    title: t('settings'),
    iconHtml: `<div class="app-tile" style="background:linear-gradient(140deg,#5f6b7a,#8a97a8)">${icon('gear', 16)}</div>`,
    width: 760,
    height: 540,
    content,
    kind: 'settings',
    className: 'dwin-settings',
    minW: 560,
    minH: 400,
  });
  win.onClose = () => {
    win = null;
  };
  content.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
  showTab(tab);
}

async function save(patch, reloadUi = false) {
  state.settings = await dd.invoke('settings:set', patch);
  emit('settings', state.settings);
  if (reloadUi) location.reload();
}

// For object fields that are off unless set (e.g. clock.seconds)
function checkOff(key, label, sub) {
  const v = (state.settings[key] || {})[sub] === true;
  return `<label class="set-check"><input type="checkbox" data-key="${key}" data-sub="${sub}" ${v ? 'checked' : ''}><span class="switch"></span><span>${escapeHtml(label)}</span></label>`;
}

function check(key, label, sub) {
  const v = sub ? (state.settings[key] || {})[sub] !== false : !!state.settings[key];
  return `<label class="set-check"><input type="checkbox" data-key="${key}" ${sub ? `data-sub="${sub}"` : ''} ${v ? 'checked' : ''}><span class="switch"></span><span>${escapeHtml(label)}</span></label>`;
}

function select(key, label, options, hint) {
  const cur = String(state.settings[key]);
  return `<label class="set-field"><span>${escapeHtml(label)}</span><select data-key="${key}">${options
    .map(([v, l]) => `<option value="${escapeHtml(v)}" ${String(v) === cur ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select>${hint ? `<small>${escapeHtml(hint)}</small>` : ''}</label>`;
}

// A select for one field of an object setting (e.g. clock.format)
function subSelect(key, sub, label, options) {
  const cur = String((state.settings[key] || {})[sub] ?? options[0][0]);
  return `<label class="set-field"><span>${escapeHtml(label)}</span><select data-key="${key}" data-sub="${sub}">${options
    .map(([v, l]) => `<option value="${escapeHtml(v)}" ${String(v) === cur ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select></label>`;
}

function number(key, label, min, max) {
  return `<label class="set-field"><span>${escapeHtml(label)}</span><input type="number" data-key="${key}" min="${min}" max="${max}" value="${escapeHtml(state.settings[key])}"></label>`;
}

function showTab(tab) {
  const root = win.body.querySelector('.settings');
  root.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  const body = root.querySelector('.set-body');
  let html = '';
  if (tab === 'general') {
    html += select('lang', t('language'), [['', t('system')], ['en', 'English'], ['ar', 'العربية']]);
    html += `<div class="set-field"><span>${t('wallpaper')}</span><div class="wall-swatches">${['petals', 'aurora', 'dusk', 'ocean']
      .map((w) => `<button class="swatch sw-${w}${state.settings.wallpaper === w ? ' active' : ''}" data-wall="${w}"></button>`).join('')}
      <button class="btn btn-small" data-wall="custom">${t('customImage')}</button></div></div>`;
    html += `<div class="set-field"><span>${t('skinsSetting')}</span><div class="set-skins"><button class="btn btn-small btn-primary b-skins">${icon('palette', 15)}<span>${t('openSkinStore')}</span></button><button class="btn btn-small b-skins-installed">${t('skInstalled')}</button></div></div>`;
    html += select('skinMode', t('skinMode'), [['auto', t('modeAuto')], ['light', t('modeLight')], ['dark', t('modeDark')]], skinHasVariants() ? t('modeHint') : t('modeNoVariants'));
    const lvl = Number.isFinite(Number(state.settings.glassLevel)) ? Number(state.settings.glassLevel) : 50;
    html += `<div class="set-field"><span>${t('glassLevel')}</span><div class="set-range"><span class="rl">${t('glassClear')}</span><input type="range" min="0" max="100" step="5" data-range="glassLevel" value="${lvl}" aria-label="${escapeHtml(t('glassLevel'))}"><span class="rl">${t('glassTinted')}</span><button class="btn btn-small b-glass-reset" ${lvl === 50 ? 'disabled' : ''}>${t('glassReset')}</button></div><small>${escapeHtml(reducedTransparency() ? t('glassReduced') : t('glassHint'))}</small></div>`;
    html += `<div class="set-field"><span>${t('widgets')}</span>${check('widgets', t('wSearch'), 'search')}${check('widgets', t('wClock'), 'clock')}${check('widgets', t('wMedia'), 'media')}<small>${escapeHtml(t('widgetsHint'))}</small></div>`;
    html += select('taskbarPos', t('tbPosition'), [['auto', t('tbPosAuto')], ['bottom', t('tbPosBottom')], ['top', t('tbPosTop')], ['left', t('tbPosLeft')], ['right', t('tbPosRight')]]);
    html += `<div class="set-field"><span>${t('tbItems')}</span><div class="set-skins"><button class="btn btn-small b-tb-edit">${icon('move', 15)}<span>${t('tbCustomize')}</span></button></div><small>${escapeHtml(t('tbHint'))}</small></div>`;
    html += subSelect('clock', 'format', t('clockFormat'), [['auto', t('clockAuto')], ['12', t('clock12')], ['24', t('clock24')]]);
    html += subSelect('clock', 'widget', t('clockWidget'), [['auto', t('clockFromSkin')], ['analog', t('clockAnalog')], ['digital', t('clockDigital')]]);
    html += `<div class="set-field"><span>${t('clockSettings')}</span>${checkOff('clock', t('clockSeconds'), 'seconds')}${check('clock', t('clockDate'), 'date')}</div>`;
    html += check('startFullscreen', t('startFullscreen'));
  } else if (tab === 'windowsTab') {
    html += select('openMode', t('openMode'), [['window', t('openModeWindow')], ['native', t('openModeNative')]]);
    html += select('windowPreset', t('windowPreset'), [['phone', t('presetPhone')], ['tablet', t('presetTablet')], ['desktop', t('presetDesktop')]], t('restartNeeded'));
    html += select('uiScale', t('uiScale'), [['0.85', t('compact')], ['1', t('normal')], ['1.2', t('large')]], t('restartNeeded'));
    html += select('imePolicy', t('imePolicy'), [['hide', t('imeHide')], ['local', t('imeLocal')], ['fallback', t('imeDevice')]], t('restartNeeded'));
    html += check('flexDisplay', t('flexDisplay'));
    html += check('keepAppsOnClose', t('keepApps'));
    html += check('gameHints', t('gameHints'));
  } else if (tab === 'videoTab') {
    html += select('videoCodec', t('codec'), [['h264', 'H.264'], ['h265', 'H.265 (HEVC)']], t('restartNeeded'));
    html += number('bitRateMbps', t('bitrate'), 1, 50);
    html += select('maxFps', t('maxFps'), [['30', '30'], ['60', '60'], ['90', '90'], ['120', '120']]);
    html += select('mirrorMaxSize', t('mirrorSize'), [['1024', '1024'], ['1280', '1280'], ['1600', '1600'], ['1920', '1920'], ['0', 'Original']]);
    html += check('audioOnConnect', t('audioOnConnect'));
    html += check('audioDup', t('audioDup'));
  } else if (tab === 'deviceTab') {
    html += check('stayAwake', t('stayAwake'));
    html += check('keepActive', t('keepActive'));
    html += check('screenOffOnConnect', t('screenOffOnConnect'));
    html += check('fetchIcons', t('fetchIcons'));
  } else if (tab === 'componentsTab') {
    html += `<div class="components"></div><button class="btn btn-small b-recheck">${icon('refresh', 14)} ${t('refresh')}</button>`;
  } else if (tab === 'about') {
    const info = state.info || {};
    html += `<div class="about"><img src="assets/logo.svg" class="about-logo" alt=""><h2>${t('appName')}</h2><p>${t('tagline')}</p>
      <p class="muted">${t('version')} ${escapeHtml(info.version || '')} · ${escapeHtml(info.platform || '')} · Electron ${escapeHtml(info.electron || '')}</p>
      <p><b>${t('by')}</b></p>
      <div class="support-box"><div class="sb-ico">${icon('coffee', 26)}</div>
        <div class="sb-txt"><b>${t('supportBoxTitle')}</b><span>${t('supportBoxText')}</span></div>
        <button class="coffee-pill b-support">${icon('heart', 15)}<span>${t('supportShort')}</span></button></div>
      <h4>${t('shortcuts')}</h4><p class="small">${t('shortcutsList')}</p>
      <p class="small muted">${t('licenses')}</p></div>`;
  }
  body.innerHTML = html;
  if (tab === 'general') {
    body.querySelector('.b-skins').onclick = () => import('./skinstore.js').then((m) => m.openSkinStore());
    body.querySelector('.b-skins-installed').onclick = () => import('./skinstore.js').then((m) => m.openSkinStore('installed'));
    body.querySelector('.b-tb-edit').onclick = () => import('./taskbar.js').then((m) => m.startEdit());
    // The glass level shows live while the slider moves, and is saved when it is let go
    const range = body.querySelector('[data-range=glassLevel]');
    const reset = body.querySelector('.b-glass-reset');
    range.oninput = () => {
      state.settings = { ...state.settings, glassLevel: Number(range.value) };
      emit('settings', state.settings);
      reset.disabled = Number(range.value) === 50;
    };
    range.onchange = () => save({ glassLevel: Number(range.value) });
    reset.onclick = async () => {
      await save({ glassLevel: 50 });
      showTab('general');
    };
  }
  if (tab === 'about') body.querySelector('.b-support').onclick = () => import('./support.js').then((m) => m.openSupport());
  if (tab === 'componentsTab') {
    renderComponents(body.querySelector('.components'));
    body.querySelector('.b-recheck').onclick = async () => {
      await refreshTools(true);
      renderComponents(body.querySelector('.components'));
    };
  }
  body.querySelectorAll('input[type=checkbox][data-key]').forEach((i) => (i.onchange = () => {
    const key = i.dataset.key;
    if (i.dataset.sub) save({ [key]: { ...(state.settings[key] || {}), [i.dataset.sub]: i.checked } });
    else save({ [key]: i.checked });
  }));
  body.querySelectorAll('select[data-key]').forEach((s) => (s.onchange = () => {
    const key = s.dataset.key;
    if (s.dataset.sub) return save({ [key]: { ...(state.settings[key] || {}), [s.dataset.sub]: s.value } });
    const numeric = ['uiScale', 'maxFps', 'mirrorMaxSize'].includes(key);
    save({ [key]: numeric ? Number(s.value) : s.value }, key === 'lang');
  }));
  body.querySelectorAll('input[type=number][data-key]').forEach((i) => (i.onchange = () => save({ [i.dataset.key]: Number(i.value) })));
  body.querySelectorAll('[data-wall]').forEach((b) => (b.onclick = async () => {
    if (b.dataset.wall === 'custom') {
      const url = await dd.invoke('wallpaper:choose').catch(() => null);
      if (url) {
        state.settings = await dd.invoke('settings:get');
        emit('settings', state.settings);
      }
    } else await save({ wallpaper: b.dataset.wall });
    showTab('general');
    toast(t('saved'), 'ok', 1200);
  }));
}
