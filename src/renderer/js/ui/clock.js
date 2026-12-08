// Clock settings (12/24 hours, seconds, date, desktop clock style) and the clock panel opened from
// the taskbar clock. The taskbar and the desktop clock both format time through here.
import { state, emit } from '../store.js';
import { t, getLang } from '../i18n.js';
import { icon } from '../icons.js';
import { dd } from '../bridge.js';
import { skinChoice } from '../theme.js';
import { anchorPopover, closePopover } from './popover.js';

const DEFAULTS = { format: 'auto', seconds: false, date: true, widget: 'auto' };

export function clockPrefs() {
  const c = state.settings.clock && typeof state.settings.clock === 'object' ? state.settings.clock : {};
  return {
    format: ['auto', '12', '24'].includes(c.format) ? c.format : DEFAULTS.format,
    seconds: c.seconds === true,
    date: c.date !== false,
    widget: ['auto', 'analog', 'digital'].includes(c.widget) ? c.widget : DEFAULTS.widget,
  };
}

// analog | digital: the user's choice, else the skin's, else analog
export function clockWidgetStyle() {
  const p = clockPrefs();
  if (p.widget !== 'auto') return p.widget;
  return skinChoice('clockWidget') || 'analog';
}

function locale() {
  return getLang() === 'ar' ? 'ar' : undefined;
}

export function formatTime(d, { seconds } = {}) {
  const p = clockPrefs();
  const opts = { hour: 'numeric', minute: '2-digit' };
  if (seconds ?? p.seconds) opts.second = '2-digit';
  if (p.format === '12') opts.hour12 = true;
  if (p.format === '24') {
    opts.hourCycle = 'h23';
    opts.hour = '2-digit';
  }
  return d.toLocaleTimeString(locale(), opts);
}

export function formatDate(d, style = 'short') {
  if (style === 'long') return d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return d.toLocaleDateString(locale(), { weekday: 'short', month: 'numeric', day: 'numeric' });
}

async function saveClock(patch) {
  const clock = { ...clockPrefs(), ...patch };
  state.settings = await dd.invoke('settings:set', { clock });
  emit('settings', state.settings);
}

// ------------------------------------------------------------------ clock panel
let pop = null;
let timer = null;

export function toggleClockPanel(anchor) {
  if (pop) {
    closePopover(pop);
    return;
  }
  pop = document.createElement('div');
  pop.className = 'tb-pop clock-pop glass';
  render();
  anchorPopover(pop, anchor, () => {
    clearInterval(timer);
    pop = null;
  });
  timer = setInterval(() => {
    if (!pop) return clearInterval(timer);
    const now = new Date();
    pop.querySelector('.ck-time').textContent = formatTime(now, { seconds: true });
    pop.querySelector('.ck-date').textContent = formatDate(now, 'long');
  }, 1000);
}

function seg(name, value, options) {
  return `<div class="seg" data-name="${name}">${options.map(([v, label]) => `<button class="${String(value) === String(v) ? 'on' : ''}" data-v="${v}">${label}</button>`).join('')}</div>`;
}

function render() {
  const p = clockPrefs();
  const now = new Date();
  pop.innerHTML = `
    <div class="ck-head"><div class="ck-time">${formatTime(now, { seconds: true })}</div><div class="ck-date">${formatDate(now, 'long')}</div></div>
    <div class="pop-sec">${icon('clock', 15)}<span>${t('clockFormat')}</span></div>
    ${seg('format', p.format, [['auto', t('clockAuto')], ['12', t('clock12')], ['24', t('clock24')]])}
    <label class="pop-row"><span>${t('clockSeconds')}</span><input type="checkbox" data-k="seconds" ${p.seconds ? 'checked' : ''}><i class="switch"></i></label>
    <label class="pop-row"><span>${t('clockDate')}</span><input type="checkbox" data-k="date" ${p.date ? 'checked' : ''}><i class="switch"></i></label>
    <div class="pop-sec">${icon('monitor', 15)}<span>${t('clockWidget')}</span></div>
    ${seg('widget', p.widget, [['auto', t('clockFromSkin')], ['analog', t('clockAnalog')], ['digital', t('clockDigital')]])}`;
  pop.querySelectorAll('.seg button').forEach((b) => (b.onclick = async () => {
    await saveClock({ [b.parentElement.dataset.name]: b.dataset.v });
    if (pop) render();
  }));
  pop.querySelectorAll('input[type=checkbox]').forEach((c) => (c.onchange = () => saveClock({ [c.dataset.k]: c.checked })));
}
