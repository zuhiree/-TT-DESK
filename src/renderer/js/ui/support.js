// "Buy me a coffee": a small, friendly way to support TT Desk through PayPal.me.
// Nothing is paid inside the app — the button opens paypal.com in the user's browser.
import { state } from '../store.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';
import { dd } from '../bridge.js';
import { toast } from './toast.js';

export const DEFAULT_SUPPORT_URL = 'https://www.paypal.com/paypalme/Topkodi';
const CURRENCY = 'USD';
const AMOUNTS = [3, 5, 10];

export function supportBase() {
  const u = (state.info && state.info.supportUrl) || DEFAULT_SUPPORT_URL;
  return /^https:\/\//.test(u) ? u.replace(/\/+$/, '') : DEFAULT_SUPPORT_URL;
}

// PayPal.me pre-fills an amount when it is added to the link, e.g. /5USD
export function supportUrl(amount) {
  const n = Number(amount);
  return n > 0 ? `${supportBase()}/${n}${CURRENCY}` : supportBase();
}

const HERO = `<svg class="sp-cup" viewBox="0 0 120 112" aria-hidden="true">
  <defs>
    <linearGradient id="spCupBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f3e7dc"/></linearGradient>
    <linearGradient id="spCoffee" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6b3f22"/><stop offset="1" stop-color="#a9693d"/></linearGradient>
  </defs>
  <g class="sp-steam" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round">
    <path class="st1" d="M47 34c-6-7 6-11 0-19"/><path class="st2" d="M60 31c-6-7 6-11 0-19"/><path class="st3" d="M73 34c-6-7 6-11 0-19"/>
  </g>
  <ellipse cx="60" cy="101" rx="44" ry="7" fill="rgba(80,20,0,.22)"/>
  <ellipse cx="60" cy="96" rx="42" ry="8.5" fill="#fff"/>
  <ellipse cx="60" cy="94.5" rx="24" ry="4" fill="#efe2d6"/>
  <path d="M90 52h4.5a11.5 11.5 0 0 1 0 23H87" fill="none" stroke="#fff" stroke-width="6.5" stroke-linecap="round"/>
  <path d="M29 46h62v21a25 25 0 0 1-25 25H54a25 25 0 0 1-25-25z" fill="url(#spCupBody)"/>
  <ellipse cx="60" cy="46" rx="31" ry="6.5" fill="url(#spCoffee)"/>
  <ellipse cx="54" cy="45" rx="9" ry="1.8" fill="rgba(255,255,255,.28)"/>
  <path class="sp-heart" d="M60 63.5c-3.6-4-10-1.6-10 3.6 0 5.8 10 11.2 10 11.2s10-5.4 10-11.2c0-5.2-6.4-7.6-10-3.6z" fill="#ff4f7b"/>
</svg>`;

let back = null;
let onKey = null;

export function closeSupport() {
  if (!back) return;
  const b = back;
  back = null;
  window.removeEventListener('keydown', onKey, true);
  b.classList.remove('show');
  setTimeout(() => b.remove(), 220);
}

export function openSupport() {
  if (back) return;
  let amount = AMOUNTS[1];
  const cups = (n) => Array.from({ length: n }, () => icon('coffee', 15)).join('');
  back = document.createElement('div');
  back.className = 'support-back';
  back.innerHTML = `
    <div class="support-card" role="dialog" aria-modal="true" aria-labelledby="sp-title">
      <div class="sp-hero">
        <span class="sp-dot d1"></span><span class="sp-dot d2"></span><span class="sp-dot d3"></span>
        <button class="sp-x" title="${t('close')}">${icon('close', 16)}</button>
        ${HERO}
      </div>
      <div class="sp-body">
        <h2 id="sp-title">${t('supportTitle')}</h2>
        <p class="sp-text">${t('supportText')}</p>
        <div class="sp-amounts" role="radiogroup" aria-label="${t('supportChoose')}">
          ${AMOUNTS.map((a, i) => `<button class="sp-amt" role="radio" data-a="${a}">
              <span class="sp-cups">${cups(i + 1)}</span><b>$${a}</b><small>${t('supportCups' + (i + 1))}</small></button>`).join('')}
          <button class="sp-amt" role="radio" data-a="0">
            <span class="sp-cups">${icon('heart', 15)}</span><b>${t('supportAny')}</b><small>${t('supportAnySub')}</small></button>
        </div>
        <button class="sp-pay"><span class="sp-pay-ico">${icon('coffee', 18)}</span><span class="sp-pay-label"></span></button>
        <div class="sp-secure">${icon('lock', 13)}<span>${t('supportSecure')}</span></div>
        <button class="sp-later">${t('supportLater')}</button>
      </div>
    </div>`;
  const pay = back.querySelector('.sp-pay');
  const select = (a) => {
    amount = a;
    back.querySelectorAll('.sp-amt').forEach((b) => {
      const on = Number(b.dataset.a) === a;
      b.classList.toggle('sel', on);
      b.setAttribute('aria-checked', String(on));
    });
    back.querySelector('.sp-pay-label').innerHTML = a > 0 ? t('supportPay', `<b>$${a}</b>`) : t('supportPayAny');
  };
  back.querySelectorAll('.sp-amt').forEach((b) => (b.onclick = () => select(Number(b.dataset.a))));
  pay.onclick = () => {
    dd.invoke('shell:external', supportUrl(amount)).catch(() => {});
    closeSupport();
    toast(t('supportThanks'), 'ok', 5000);
  };
  back.querySelector('.sp-x').onclick = closeSupport;
  back.querySelector('.sp-later').onclick = closeSupport;
  back.addEventListener('pointerdown', (e) => {
    if (e.target === back) closeSupport();
  });
  onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeSupport();
    }
  };
  window.addEventListener('keydown', onKey, true);
  select(amount);
  document.body.appendChild(back);
  requestAnimationFrame(() => back && back.classList.add('show'));
  pay.focus();
}

// The small coffee button used in the taskbar, the connect screen and Settings → About.
export function supportButton(kind = 'chip') {
  const b = document.createElement('button');
  b.className = kind === 'chip' ? 'tb-btn glass-chip tb-coffee' : `coffee-pill ${kind}`;
  b.title = t('supportShort');
  b.innerHTML = kind === 'chip' ? icon('coffee', 18) : `${icon('coffee', 16)}<span>${t('supportShort')}</span>`;
  b.onclick = openSupport;
  return b;
}
