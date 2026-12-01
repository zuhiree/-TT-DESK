// Toasts, confirm dialogs and context menus
import { escapeHtml } from '../icons.js';
import { t } from '../i18n.js';

let host = null;

export function toast(message, kind = 'info', ms = 3200, action = null) {
  if (!host) {
    host = document.createElement('div');
    host.className = 'toasts';
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.textContent = message;
  if (action) {
    const b = document.createElement('button');
    b.className = 'toast-action';
    b.textContent = action.label;
    b.onclick = () => {
      el.remove();
      action.onClick();
    };
    el.appendChild(b);
    el.classList.add('has-action');
  }
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 250);
  }, ms);
}

export function confirmDialog(message, { okLabel, danger = false } = {}) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal glass"><p>${escapeHtml(message)}</p><div class="modal-actions">
      <button class="btn" data-r="0">${t('cancel')}</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-r="1">${escapeHtml(okLabel || t('ok'))}</button></div></div>`;
    const done = (v) => {
      back.remove();
      resolve(v);
    };
    back.addEventListener('pointerdown', (e) => {
      if (e.target === back) done(false);
    });
    back.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => done(b.dataset.r === '1')));
    document.body.appendChild(back);
    back.querySelector('[data-r="1"]').focus();
  });
}

let openMenu = null;

export function closeMenu() {
  if (openMenu) {
    openMenu.remove();
    openMenu = null;
  }
}

// items: [{ label, icon, action, danger, separator }]
export function contextMenu(x, y, items) {
  closeMenu();
  const m = document.createElement('div');
  m.className = 'ctx-menu glass';
  for (const it of items) {
    if (!it) continue;
    if (it.separator) {
      m.appendChild(Object.assign(document.createElement('div'), { className: 'ctx-sep' }));
      continue;
    }
    const b = document.createElement('button');
    b.className = 'ctx-item' + (it.danger ? ' danger' : '');
    b.innerHTML = `${it.icon || '<span class="ico-sp"></span>'}<span>${escapeHtml(it.label)}</span>`;
    b.onclick = () => {
      closeMenu();
      it.action();
    };
    m.appendChild(b);
  }
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, window.innerWidth - r.width - 8) + 'px';
  m.style.top = Math.min(y, window.innerHeight - r.height - 8) + 'px';
  openMenu = m;
}

window.addEventListener('pointerdown', (e) => {
  if (openMenu && !openMenu.contains(e.target)) closeMenu();
}, true);
window.addEventListener('blur', closeMenu);
