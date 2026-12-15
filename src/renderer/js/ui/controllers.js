// TT Desk Gaming — Controller Center page of the Gaming Center: controllers connected to the computer,
// live input, a button test and a vibration test (Gamepad API), and sending them to the Android device (A3b).
import { state, on } from '../store.js';
import * as PL from '../padlink.js';
import { t } from '../i18n.js';
import { icon, escapeHtml } from '../icons.js';
import { toast } from './toast.js';
import * as G from '../gaming/gamepads.js';

const DRIFT_FRAMES = 90; // ~1.5 s of an untouched stick away from the centre

const st = {
  body: null,
  isActive: () => false,
  raf: 0,
  sig: null,
  selected: null, // key of the selected controller
  tests: new Map(), // key -> test
  drift: new Map(), // key -> frames off-centre
  offs: [],
  checking: false,
};

const keyOf = (s) => `${s.index}|${s.id}`;

function readPads() {
  try {
    return G.listGamepads(navigator.getGamepads ? navigator.getGamepads() : []);
  } catch {
    return [];
  }
}

function livePad(index) {
  try {
    return (navigator.getGamepads ? navigator.getGamepads() : [])[index] || null;
  } catch {
    return null;
  }
}

// Renders the page into body and keeps it live while isActive() is true.
export function mountControllers(body, { header, isActive }) {
  stopControllers();
  st.body = body;
  st.isActive = isActive;
  st.sig = null;
  body.innerHTML = `${header(t('gNavControllers'), t('gPadsSub'))}
    <div class="g-pads"></div>
    <div class="g-pad-view"></div>
    <div class="g-card-box g-pad-phone"></div>`;
  window.addEventListener('gamepadconnected', onConnectChange);
  st.offs = ['padlink', 'device-selected', 'device-deselected', 'windows-changed'].map((ev) => on(ev, renderPhone));
  renderPhone();
  if (state.serial && PL.supportOf(state.serial).supported === null) checkSupport(false);
  window.addEventListener('gamepaddisconnected', onConnectChange);
  tick();
}

export function stopControllers() {
  if (st.raf) cancelAnimationFrame(st.raf);
  st.raf = 0;
  window.removeEventListener('gamepadconnected', onConnectChange);
  window.removeEventListener('gamepaddisconnected', onConnectChange);
  st.offs.forEach((off) => off());
  st.offs = [];
  st.body = null;
}

async function checkSupport(force) {
  if (!state.serial || st.checking) return;
  st.checking = true;
  renderPhone();
  await PL.checkDevice(state.serial, force);
  st.checking = false;
  renderPhone();
}

// "Use with your Android device": device support, which window has the controllers, how to send them
function renderPhone() {
  const host = st.body && st.body.querySelector('.g-pad-phone');
  if (!host) return;
  const head = `<h3>${icon('phone', 16)}${escapeHtml(t('gPadPhoneTitle'))}</h3>`;
  if (!state.serial) {
    host.innerHTML = `${head}<p>${escapeHtml(t('gPadPhoneConnect'))}</p>`;
    return;
  }
  const d = state.device || {};
  const dev = d.model || state.serial;
  const sup = PL.supportOf(state.serial);
  let supLine;
  if (st.checking) supLine = `<span class="g-badge g-st-none">${escapeHtml(t('gPadChecking'))}</span>`;
  else if (sup.supported === true) supLine = `<span class="g-badge g-st-ok">${escapeHtml(t('gPadSupported'))}</span>`;
  else if (sup.supported === false) supLine = `<span class="g-badge g-st-bad">${escapeHtml(t('gPadNotSupported'))}</span>`;
  else supLine = `<span class="g-badge g-st-none">${escapeHtml(t('gPadNotChecked'))}</span>`;
  const why = sup.failed ? t('gPadFailedNote', dev) : sup.supported === false ? t('gPadUnsupportedNote', dev) : '';
  const stt = PL.status();
  let use = '';
  if (sup.supported !== false) {
    use = stt.view
      ? `<div class="g-pad-sent">${icon('joystick', 15)}<span>${escapeHtml(t('gPadSentTo', stt.windowName, stt.pads.length))}</span><button class="btn btn-small g-pad-stop">${escapeHtml(t('gPadStop'))}</button></div>`
      : `<p>${escapeHtml(t('gPadHowSend'))}</p>`;
    use += `<p class="g-muted g-small">${escapeHtml(d.sdk >= 35 ? t('gPadScopeWindow', d.android || '15+') : t('gPadScopeFocus', d.android || '?'))}</p>`;
  }
  const nonStd = PL.readPads().filter((p) => !p.standard);
  host.innerHTML = `${head}
    <div class="g-pad-sup"><span>${escapeHtml(t('gPadVirtualOn', dev))}</span>${supLine}
      <button class="btn btn-small g-pad-check"${st.checking ? ' disabled' : ''}>${icon('refresh', 13)}${escapeHtml(t('gPadCheck'))}</button></div>
    ${why ? `<div class="g-note">${escapeHtml(why)}</div>` : ''}
    ${use}
    ${nonStd.length ? `<p class="g-muted g-small">${escapeHtml(t('gPadNonStdNote', nonStd.map((p) => p.name).join(', ')))}</p>` : ''}`;
  host.querySelector('.g-pad-check').onclick = () => checkSupport(true);
  const stop = host.querySelector('.g-pad-stop');
  if (stop) stop.onclick = () => PL.detach();
}

function onConnectChange() {
  st.sig = null; // rebuild on the next frame
  renderPhone();
}

function tick() {
  st.raf = 0;
  if (!st.body || !st.body.isConnected || !st.isActive()) {
    stopControllers();
    return;
  }
  const pads = readPads();
  const sig = pads.map(keyOf).join('\n');
  if (sig !== st.sig) {
    st.sig = sig;
    if (!pads.some((p) => keyOf(p) === st.selected)) st.selected = pads.length ? keyOf(pads[0]) : null;
    renderList(pads);
    renderView(pads.find((p) => keyOf(p) === st.selected) || null);
  }
  const cur = pads.find((p) => keyOf(p) === st.selected);
  if (cur) update(cur);
  st.raf = requestAnimationFrame(tick);
}

// ------------------------------------------------------------------ static parts

function renderList(pads) {
  const host = st.body.querySelector('.g-pads');
  if (!pads.length) {
    host.innerHTML = `<div class="g-empty g-pads-empty">${icon('gamepad', 34)}<b>${escapeHtml(t('gPadsNone'))}</b>
      <ol><li>${escapeHtml(t('gPadsHow1'))}</li><li>${escapeHtml(t('gPadsHow2'))}</li></ol><span>${escapeHtml(t('gPadsHow3'))}</span></div>`;
    return;
  }
  host.innerHTML = `<div class="g-pad-tabs">${pads.map((p) => `<button class="g-pad-tab${keyOf(p) === st.selected ? ' active' : ''}" data-key="${escapeHtml(keyOf(p))}">
      ${icon('gamepad', 16)}<span>${escapeHtml(p.name)}</span><i class="g-live"></i></button>`).join('')}</div>`;
  host.querySelectorAll('.g-pad-tab').forEach((b) => (b.onclick = () => {
    st.selected = b.dataset.key;
    st.sig = null;
  }));
}

function chip(text, tone = '') {
  return `<span class="g-badge ${tone}">${escapeHtml(text)}</span>`;
}

function renderView(p) {
  const host = st.body.querySelector('.g-pad-view');
  if (!p) {
    host.innerHTML = '';
    return;
  }
  const key = keyOf(p);
  if (!st.tests.has(key)) st.tests.set(key, G.createTest(p.buttons.length, p.axes.length, p.standard));
  const vib = p.rumble.trigger ? t('gPadVibTrig') : p.rumble.dual ? t('gPadVibYes') : t('gPadVibNo');
  const info = `<dl class="g-fields g-pad-fields">
      <div class="g-field"><dt>${escapeHtml(t('gPadBrand'))}</dt><dd>${escapeHtml(p.brand || t('gNotReported'))}</dd></div>
      <div class="g-field"><dt>${escapeHtml(t('gPadIds'))}</dt><dd>${p.vendorId ? `${escapeHtml(p.vendorId)}:${escapeHtml(p.productId)}` : escapeHtml(t('gNotReported'))}</dd></div>
      <div class="g-field"><dt>${escapeHtml(t('gPadLayout'))}</dt><dd>${escapeHtml(p.standard ? t('gPadStandard') : t('gPadNonStandard'))}<small>${escapeHtml(t('gPadCounts', p.buttons.length, p.axes.length))}</small></dd></div>
      <div class="g-field"><dt>${escapeHtml(t('gPadVibration'))}</dt><dd>${escapeHtml(vib)}</dd></div>
    </dl>`;
  const vibBtns = `${p.rumble.dual ? `<button class="btn btn-small g-vib" data-fx="dual-rumble">${icon('gamepad', 14)}${escapeHtml(t('gPadVibTest'))}</button>` : ''}
    ${p.rumble.trigger ? `<button class="btn btn-small g-vib" data-fx="trigger-rumble">${icon('gamepad', 14)}${escapeHtml(t('gPadTrigTest'))}</button>` : ''}`;
  const live = p.standard ? diagram(p) : rawGrid(p);
  host.innerHTML = `<div class="g-pad-grid">
      <div class="g-card-box g-pad-live"><div class="g-pad-title"><h3>${escapeHtml(p.name)}</h3>${p.standard ? chip(t('gPadStandard'), 'g-st-ok') : chip(t('gPadNonStandardShort'), 'g-st-warn')}</div>
        ${live}
        <div class="g-pad-axes">${p.axes.map((_, i) => `<div class="g-axis" data-a="${i}"><span>${escapeHtml(axisName(p, i))}</span><div class="g-axis-bar"><i></i></div><code>0.00</code></div>`).join('')}</div>
        <div class="g-pad-drift g-note" hidden></div>
      </div>
      <div class="g-pad-side">
        <div class="g-card-box">${info}<div class="g-pad-vibs">${vibBtns}</div></div>
        <div class="g-card-box g-pad-test"><div class="g-pad-title"><h3>${escapeHtml(t('gPadTestTitle'))}</h3><button class="btn btn-small g-pad-reset">${icon('refresh', 13)}${escapeHtml(t('gPadReset'))}</button></div>
          <p class="g-muted g-small">${escapeHtml(t('gPadTestHint'))}</p>
          <div class="g-pad-tbtns">${p.buttons.map((_, i) => `<span class="g-tb" data-b="${i}">${escapeHtml(G.buttonLabel(p.layout, i, p.standard))}</span>`).join('')}</div>
          <div class="g-pad-tline g-pad-tcount"></div>
          ${p.standard ? `<div class="g-pad-tline g-pad-tstick" data-s="left"></div><div class="g-pad-tline g-pad-tstick" data-s="right"></div><div class="g-pad-tline g-pad-ttrig"></div>` : '<div class="g-pad-tline g-pad-taxes"></div>'}
          <div class="g-pad-done" hidden>${icon('check', 15)}${escapeHtml(t('gPadTestDone'))}</div>
        </div>
      </div>
    </div>`;
  host.querySelector('.g-pad-reset').onclick = () => {
    st.tests.set(key, G.createTest(p.buttons.length, p.axes.length, p.standard));
    st.drift.delete(key);
  };
  host.querySelectorAll('.g-vib').forEach((b) => (b.onclick = () => vibrate(p.index, b.dataset.fx)));
}

function axisName(p, i) {
  if (!p.standard || i > 3) return `${t('gPadAxis')} ${i + 1}`;
  return [t('gPadLX'), t('gPadLY'), t('gPadRX'), t('gPadRY')][i];
}

async function vibrate(index, fx) {
  const gp = livePad(index);
  const act = gp && gp.vibrationActuator;
  if (!act || typeof act.playEffect !== 'function') {
    toast(t('gPadVibFail', t('gPadVibNo')), 'error');
    return;
  }
  const params = fx === 'trigger-rumble'
    ? { startDelay: 0, duration: 500, leftTrigger: 0.8, rightTrigger: 0.8, weakMagnitude: 0, strongMagnitude: 0 }
    : { startDelay: 0, duration: 600, weakMagnitude: 0.6, strongMagnitude: 0.9 };
  try {
    const r = await act.playEffect(fx, params);
    if (r && r !== 'complete' && r !== 'preempted') toast(t('gPadVibFail', r), 'error');
  } catch (e) {
    toast(t('gPadVibFail', e.message || String(e)), 'error');
  }
}

// Controller picture for the standard layout. Elements carry data-b (button index) / data-stick.
function diagram(p) {
  const L = (i) => escapeHtml(G.buttonLabel(p.layout, i, true));
  const face = (i, cx, cy) => `<g class="pb" data-b="${i}"><circle cx="${cx}" cy="${cy}" r="15"/><text x="${cx}" y="${cy + 5}">${L(i)}</text></g>`;
  const small = (i, x, y, w) => `<g class="pb" data-b="${i}"><rect x="${x}" y="${y}" width="${w}" height="16" rx="8"/><text x="${x + w / 2}" y="${y + 12}" class="sm">${L(i)}</text></g>`;
  const dpad = (i, x, y, w, h) => `<g class="pb" data-b="${i}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4"/></g>`;
  const stickEl = (side, cx, cy, i) => `<g class="pstick" data-stick="${side}" data-cx="${cx}" data-cy="${cy}"><circle class="pring" cx="${cx}" cy="${cy}" r="26"/>
      <g class="pb" data-b="${i}"><circle class="pknob" cx="${cx}" cy="${cy}" r="15"/><text x="${cx}" y="${cy + 4}" class="sm">${L(i)}</text></g></g>`;
  const trig = (i, x) => `<g class="ptrig" data-b="${i}"><rect class="ptrig-bg" x="${x}" y="6" width="70" height="12" rx="6"/><rect class="ptrig-fill" x="${x}" y="6" width="0" height="12" rx="6" data-x="${x}"/>
      <text x="${x + 35}" y="32" class="sm">${L(i)}</text></g>`;
  return `<svg class="g-pad-svg" viewBox="0 0 420 250" role="img" aria-label="${escapeHtml(p.name)}">
    <path class="pbody" d="M95 52 C60 52 40 70 30 110 L12 190 C5 225 35 245 62 228 L110 190 L310 190 L358 228 C385 245 415 225 408 190 L390 110 C380 70 360 52 325 52 Z"/>
    ${trig(6, 70)}${trig(7, 280)}
    ${small(4, 78, 40, 64)}${small(5, 278, 40, 64)}
    ${stickEl('left', 105, 105, 10)}
    ${dpad(12, 148, 140, 16, 20)}${dpad(13, 148, 176, 16, 20)}${dpad(14, 126, 160, 22, 16)}${dpad(15, 164, 160, 22, 16)}
    ${stickEl('right', 262, 165, 11)}
    ${face(0, 318, 132)}${face(1, 348, 104)}${face(2, 288, 104)}${face(3, 318, 76)}
    ${small(8, 168, 96, 40)}${small(9, 212, 96, 40)}
    <g class="pb" data-b="16"><circle cx="210" cy="70" r="13"/><text x="210" y="74" class="sm">${L(16)}</text></g>
  </svg>${p.buttons.length > 17 ? `<div class="g-pad-extra">${p.buttons.slice(17).map((_, j) => `<span class="g-tb pbx" data-b="${17 + j}">${escapeHtml(G.buttonLabel(p.layout, 17 + j, true))}</span>`).join('')}</div>` : ''}`;
}

function rawGrid(p) {
  return `<p class="g-muted g-small">${escapeHtml(t('gPadNonStandard'))}</p>
    <div class="g-pad-raw">${p.buttons.map((_, i) => `<span class="g-tb pbx" data-b="${i}">${i + 1}</span>`).join('')}</div>`;
}

// ------------------------------------------------------------------ live update (every frame)

function update(p) {
  const host = st.body.querySelector('.g-pad-view');
  if (!host) return;
  const key = keyOf(p);
  // pressed buttons in the picture / raw grid
  host.querySelectorAll('.g-pad-live [data-b]').forEach((el) => {
    const b = p.buttons[+el.dataset.b];
    el.classList.toggle('on', !!b && (b.pressed || b.value > 0.5));
  });
  host.querySelectorAll('.ptrig').forEach((el) => {
    const b = p.buttons[+el.dataset.b] || { value: 0 };
    const fill = el.querySelector('.ptrig-fill');
    fill.setAttribute('width', String(Math.round(70 * b.value)));
  });
  host.querySelectorAll('.pstick').forEach((el) => {
    const left = el.dataset.stick === 'left';
    const x = p.axes[left ? 0 : 2] || 0;
    const y = p.axes[left ? 1 : 3] || 0;
    el.querySelector('.pb').setAttribute('transform', `translate(${(x * 11).toFixed(1)} ${(y * 11).toFixed(1)})`);
    el.classList.toggle('active', G.stick(x, y).active);
  });
  host.querySelectorAll('.g-axis').forEach((el) => {
    const v = p.axes[+el.dataset.a] || 0;
    const bar = el.querySelector('i');
    bar.style.insetInlineStart = v < 0 ? `${50 + v * 50}%` : '50%';
    bar.style.width = `${Math.abs(v) * 50}%`;
    el.querySelector('code').textContent = v.toFixed(2);
  });
  // drift: an untouched stick that rests away from the centre
  const off = G.restingOffCentre(p);
  const n = off.length ? (st.drift.get(key) || 0) + 1 : 0;
  st.drift.set(key, n);
  const drift = host.querySelector('.g-pad-drift');
  if (drift) {
    const show = n >= DRIFT_FRAMES;
    drift.hidden = !show;
    if (show) drift.textContent = t('gPadDrift', off.map((s) => (s === 'left' ? t('gPadLeftStick') : t('gPadRightStick'))).join(' · '));
  }
  // test
  const test = st.tests.get(key);
  if (!test) return;
  G.recordTest(test, p);
  const pr = G.testProgress(test);
  host.querySelectorAll('.g-pad-tbtns .g-tb').forEach((el) => el.classList.toggle('ok', test.buttons.has(+el.dataset.b)));
  const setText = (sel, text, ok) => {
    const el = host.querySelector(sel);
    if (!el) return;
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle('ok', !!ok);
  };
  setText('.g-pad-tcount', t('gPadButtonsTested', pr.buttonsTested, pr.buttonCount), pr.buttonsTested >= pr.buttonCount);
  if (pr.sticks) {
    const arrows = { up: '↑', down: '↓', left: '←', right: '→' };
    for (const side of ['left', 'right']) {
      const got = pr.stickDirs[side];
      const label = side === 'left' ? t('gPadLeftStick') : t('gPadRightStick');
      setText(`.g-pad-tstick[data-s="${side}"]`, `${label}: ${['up', 'down', 'left', 'right'].map((d) => (got.includes(d) ? arrows[d] : '·')).join(' ')}`, pr.sticks[side]);
    }
    setText('.g-pad-ttrig', `${t('gPadTriggers')}: ${pr.triggersFull.lt ? '✓' : '·'} ${pr.triggersFull.rt ? '✓' : '·'}`, pr.triggersFull.lt && pr.triggersFull.rt);
  } else {
    setText('.g-pad-taxes', t('gPadAxesMoved', pr.axesMoved, p.axes.length), pr.axesMoved >= p.axes.length);
  }
  const done = host.querySelector('.g-pad-done');
  if (done) done.hidden = !pr.done;
}
