// Live preview: try a skin on the real desktop before installing or applying it. The main process
// downloads and checks the package into a private folder; here the look is applied for a minute
// with a bar to keep it or go back. Nothing in the settings changes unless the user keeps it.
import { state, emit } from '../store.js';
import { t } from '../i18n.js';
import { icon, escapeHtml } from '../icons.js';
import { dd } from '../bridge.js';
import { applyTheme } from '../theme.js';
import { toast } from './toast.js';

export const TRIAL_SECONDS = 60;
const R = 11;
const LEN = 2 * Math.PI * R;

let bar = null;
let timer = null;
let left = 0;
let onEnd = null;
let ending = false;

export function trialActive() {
  return !!state.skinTrial;
}

function applyLook(skin) {
  applyTheme(skin);
  emit('skin-changed', state.skinActive);
}

function closeBar() {
  if (timer) clearInterval(timer);
  timer = null;
  if (bar) bar.remove();
  bar = null;
}

function tick() {
  left -= 1;
  if (!bar) return;
  bar.querySelector('.tr-left').textContent = t('trialBack', Math.max(0, left));
  bar.querySelector('.fg').style.strokeDashoffset = String(LEN * (1 - Math.max(0, left) / TRIAL_SECONDS));
  if (left <= 0) endTrial(false);
}

function showBar(name) {
  closeBar();
  bar = document.createElement('div');
  bar.className = 'trial-bar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = `<span class="tr-ico">${icon('eye', 18)}</span>
    <span class="tr-txt"><b>${escapeHtml(t('trialTitle', name))}</b><span class="tr-left">${escapeHtml(t('trialBack', TRIAL_SECONDS))}</span></span>
    <svg class="tr-ring" viewBox="0 0 26 26" aria-hidden="true"><circle class="bg" cx="13" cy="13" r="${R}"/><circle class="fg" cx="13" cy="13" r="${R}" stroke-dasharray="${LEN}" stroke-dashoffset="0"/></svg>
    <button class="tr-cancel">${escapeHtml(t('trialCancel'))}</button>
    <button class="tr-keep">${escapeHtml(t('trialKeep'))}</button>`;
  bar.querySelector('.tr-keep').onclick = () => endTrial(true);
  bar.querySelector('.tr-cancel').onclick = () => endTrial(false);
  document.body.appendChild(bar);
  left = TRIAL_SECONDS;
  timer = setInterval(tick, 1000);
}

// id: skin id; name: shown in the bar; end(kept, result) is called when the preview is over
export async function startTrial(id, name, end = null) {
  if (state.skinTrial) await endTrial(false, { quiet: true });
  const r = await dd.invoke('skins:preview-start', id);
  if (!r || !r.skin) throw new Error('[theme-invalid] nothing to preview');
  state.skinTrial = r.skin;
  onEnd = end;
  applyLook(r.skin);
  showBar(name);
  return r;
}

export async function endTrial(keep, { quiet = false } = {}) {
  if (ending || !state.skinTrial) return null;
  ending = true;
  closeBar();
  const cb = onEnd;
  onEnd = null;
  let r = null;
  try {
    r = await dd.invoke('skins:preview-end', !!keep);
  } catch (e) {
    toast(String((e && e.message) || e), 'error', 6000);
  } finally {
    state.skinTrial = null;
    ending = false;
  }
  if (r && r.settings) state.settings = r.settings;
  if (r && r.active) state.skinActive = r.active;
  applyLook(state.skinActive ? state.skinActive.skin : null);
  emit('settings', state.settings);
  if (!quiet && keep && r) toast(t('trialKept'), 'ok', 2200);
  if (cb) cb(!!keep, r);
  return r;
}
