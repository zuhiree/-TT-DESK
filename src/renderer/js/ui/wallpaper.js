// Procedural wallpapers (drawn on a canvas, original artwork) + custom image support.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function petals(ctx, w, h) {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#e9eef4');
  bg.addColorStop(0.55, '#dfe7ef');
  bg.addColorStop(1, '#cfdbe6');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const r = rng(7);
  const palette = [
    [196, 70, 34], [202, 78, 44], [190, 60, 52], [208, 64, 60], [178, 55, 44],
    [214, 72, 70], [170, 45, 62], [222, 60, 54], [160, 50, 50], [70, 55, 62],
  ];
  const clusters = [
    { x: 0.78, y: 0.3, s: 0.34, n: 1100 },
    { x: 0.42, y: 0.8, s: 0.32, n: 1200 },
    { x: 0.97, y: 0.84, s: 0.3, n: 800 },
    { x: 0.1, y: 1.02, s: 0.24, n: 520 },
  ];
  const items = [];
  const unit = Math.min(w, h);
  for (const c of clusters) {
    for (let i = 0; i < c.n; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.pow(r(), 0.65) * c.s * unit;
      const x = c.x * w + Math.cos(a) * d * 1.25;
      const y = c.y * h + Math.sin(a) * d;
      items.push({ x, y, a: a + (r() - 0.5) * 0.9, len: unit * (0.03 + r() * 0.05) * (1 - (d / (c.s * unit)) * 0.35), depth: d / (c.s * unit), col: palette[Math.floor(r() * palette.length)], k: r() });
    }
  }
  // far petals first
  items.sort((p, q) => q.depth - p.depth);
  for (const p of items) {
    const [hh, ss, ll] = p.col;
    const light = ll + (1 - p.depth) * 14 + (p.k - 0.5) * 10;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.a);
    const g = ctx.createLinearGradient(0, 0, p.len, 0);
    g.addColorStop(0, `hsla(${hh},${ss}%,${light - 16}%,0.95)`);
    g.addColorStop(1, `hsla(${hh + 8},${ss}%,${Math.min(92, light + 18)}%,0.95)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(p.len * 0.5, -p.len * 0.32, p.len, 0);
    ctx.quadraticCurveTo(p.len * 0.5, p.len * 0.32, 0, 0);
    ctx.fill();
    ctx.strokeStyle = `hsla(${hh},${ss}%,${light - 24}%,0.35)`;
    ctx.lineWidth = Math.max(0.6, p.len / 60);
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(p.len * 0.1, 0);
      ctx.quadraticCurveTo(p.len * 0.5, i * p.len * 0.07, p.len * 0.95, i * p.len * 0.04);
      ctx.stroke();
    }
    ctx.restore();
  }
  // soft light from the top-left
  const glow = ctx.createRadialGradient(w * 0.15, h * 0.1, 0, w * 0.15, h * 0.1, unit * 0.9);
  glow.addColorStop(0, 'rgba(255,255,255,0.55)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
}

function blobs(ctx, w, h, base, colors, seed) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, base[0]);
  g.addColorStop(1, base[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const r = rng(seed);
  ctx.filter = `blur(${Math.round(Math.min(w, h) / 14)}px)`;
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.globalAlpha = 0.55 + r() * 0.35;
    ctx.beginPath();
    ctx.ellipse(r() * w, r() * h, (0.15 + r() * 0.3) * w, (0.1 + r() * 0.25) * h, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.filter = 'none';
}

function dusk(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#1d1740');
  g.addColorStop(0.5, '#7a3b74');
  g.addColorStop(0.78, '#f08a5d');
  g.addColorStop(1, '#f8c77a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const r = rng(3);
  const layers = [['#3b2457', 0.62], ['#2a1a44', 0.72], ['#170f2c', 0.84]];
  for (const [col, base] of layers) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, h);
    let y = base * h;
    for (let x = 0; x <= w; x += w / 40) {
      y = Math.max(base * h - h * 0.12, Math.min(base * h + h * 0.06, y + (r() - 0.5) * h * 0.06));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,240,210,0.9)';
  ctx.beginPath();
  ctx.arc(w * 0.72, h * 0.58, Math.min(w, h) * 0.06, 0, Math.PI * 2);
  ctx.fill();
}

export const WALLPAPERS = ['petals', 'aurora', 'dusk', 'ocean'];

export function renderWallpaper(canvas, name, customUrl) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(320, Math.round(window.innerWidth * dpr));
  const h = Math.max(240, Math.round(window.innerHeight * dpr));
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (name === 'custom' && customUrl) {
    const img = new Image();
    img.onload = () => {
      const s = Math.max(w / img.width, h / img.height);
      ctx.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
    };
    img.onerror = () => petals(ctx, w, h);
    img.src = customUrl;
    return;
  }
  if (name === 'aurora') blobs(ctx, w, h, ['#071a2c', '#0b2a3a'], ['#16c4a6', '#2a7fff', '#7b5cff', '#00e0ff'], 11);
  else if (name === 'ocean') blobs(ctx, w, h, ['#0a3d62', '#0b1d3a'], ['#0fb9b1', '#3dc1d3', '#1e90ff', '#273c75'], 5);
  else if (name === 'dusk') dusk(ctx, w, h);
  else petals(ctx, w, h);
}

export function wallpaperIsDark(name) {
  return name === 'aurora' || name === 'ocean' || name === 'dusk';
}
