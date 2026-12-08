// Small panels that open from a taskbar item (battery, clock, device). They open towards the inside of
// the screen whatever side the taskbar is on, and close on a click outside or Escape.
let current = null;

export function anchorPopover(pop, anchor, onClose) {
  if (current) closePopover(current.pop);
  document.getElementById('app').appendChild(pop);
  place(pop, anchor);
  const outside = (e) => {
    if (!pop.contains(e.target) && !anchor.contains(e.target)) closePopover(pop);
  };
  const esc = (e) => {
    if (e.key === 'Escape') closePopover(pop);
  };
  current = { pop, onClose, outside, esc };
  setTimeout(() => {
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', esc, true);
  }, 0);
}

export function closePopover(pop) {
  if (!current || (pop && current.pop !== pop)) {
    if (pop) pop.remove();
    return;
  }
  const c = current;
  current = null;
  window.removeEventListener('pointerdown', c.outside, true);
  window.removeEventListener('keydown', c.esc, true);
  c.pop.remove();
  if (c.onClose) c.onClose();
}

export function place(pop, anchor) {
  const r = anchor.getBoundingClientRect();
  const W = window.innerWidth;
  const H = window.innerHeight;
  const p = pop.getBoundingClientRect();
  const gap = 10;
  const side = document.body.classList.contains('tb-pos-left') && !anchor.closest('.topbar')
    ? 'left'
    : document.body.classList.contains('tb-pos-right') && !anchor.closest('.topbar')
      ? 'right'
      : r.top < H / 2
        ? 'top'
        : 'bottom';
  let x;
  let y;
  if (side === 'left') {
    x = r.right + gap;
    y = r.top + r.height / 2 - p.height / 2;
  } else if (side === 'right') {
    x = r.left - gap - p.width;
    y = r.top + r.height / 2 - p.height / 2;
  } else {
    x = r.left + r.width / 2 - p.width / 2;
    y = side === 'top' ? r.bottom + gap : r.top - gap - p.height;
  }
  pop.style.left = Math.round(Math.max(8, Math.min(W - p.width - 8, x))) + 'px';
  pop.style.top = Math.round(Math.max(8, Math.min(H - p.height - 8, y))) + 'px';
}
