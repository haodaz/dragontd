// Canvas, input routing, art cache and the shared drawing kit (bright, soft-shadow style).
import { loadPx, trim, crop, scaleTo } from './px.js';

export const W = 360, H = 640;
export const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","WenQuanYi Zen Hei",sans-serif';
export const INK = '#2b3550', INK2 = '#5c6782', INK3 = '#8d96ad';

export const canvas = document.getElementById('game');
export const ctx = canvas.getContext('2d');
export const view = { RES: 2, fit: 1, offX: 0, offY: 0, gen: 0 };

export function resize() {
  const vw = window.innerWidth, vh = window.innerHeight;
  view.fit = Math.min(vw / W, vh / H);
  const dpr = window.devicePixelRatio || 1;
  view.RES = Math.min(3, Math.max(1, Math.ceil(dpr * view.fit * 4) / 4));
  canvas.width = Math.round(W * view.RES); canvas.height = Math.round(H * view.RES);
  if (canvas.style) {
    canvas.style.width = W * view.fit + 'px'; canvas.style.height = H * view.fit + 'px';
    view.offX = (vw - W * view.fit) / 2; view.offY = (vh - H * view.fit) / 2;
    canvas.style.left = view.offX + 'px'; canvas.style.top = view.offY + 'px';
  }
  view.gen++;
}

// ---- Input -----------------------------------------------------------------------------------
// Buttons are rebuilt every frame by the draw code; the topmost one under the finger wins.
// Anything else goes to the current scene's down/move/up handlers.
export const input = { buttons: [], scene: null };
export function addBtn(x, y, w, h, fn) { input.buttons.push({ x, y, w, h, fn }); }
const toLogical = (ev) => [(ev.clientX - view.offX) / view.fit, (ev.clientY - view.offY) / view.fit];
export function bindInput() {
  canvas.addEventListener('pointerdown', (ev) => {
    if (ev.preventDefault) ev.preventDefault();
    const [x, y] = toLogical(ev);
    const b = [...input.buttons].reverse().find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (b) { b.fn(); return; }
    try { canvas.setPointerCapture(ev.pointerId); } catch { /* not all browsers */ }
    input.scene?.down?.(x, y);
  });
  canvas.addEventListener('pointermove', (ev) => { const [x, y] = toLogical(ev); input.scene?.move?.(x, y); });
  canvas.addEventListener('pointerup', (ev) => { const [x, y] = toLogical(ev); input.scene?.up?.(x, y); });
  canvas.addEventListener('pointercancel', () => input.scene?.cancel?.());
}

// ---- Persistent storage ----------------------------------------------------------------------
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage may be unavailable */ } },
};

// ---- Art -------------------------------------------------------------------------------------
export const art = {}; // id -> { portrait, dragon, face } trimmed full-size canvases
const cache = new Map();
function scaled(id, key, src, lw, lh) {
  const k = `${id}|${key}|${lw}|${lh}|${view.RES}`;
  let c = cache.get(k);
  if (!c) { c = scaleTo(src, lw * view.RES, lh * view.RES); cache.set(k, c); }
  return c;
}
export function dragonFig(id, lw) {
  lw = Math.round(lw);
  const p = art[id].dragon, h = Math.round(lw * p.height / p.width);
  return { img: scaled(id, 'dragon', p, lw, h), w: lw, h };
}
export function humanFig(id, lh) {
  lh = Math.round(lh);
  const p = art[id].portrait, w = Math.round(lh * p.width / p.height);
  return { img: scaled(id, 'human', p, w, lh), w, h: lh };
}
export function faceImg(id, size) {
  let f = art[id].face;
  if (!f) {
    const p = art[id].portrait, s = Math.round(p.width * 0.56);
    f = art[id].face = crop(p, Math.round((p.width - s) / 2), Math.round(p.height * 0.015), s, s);
  }
  return scaled(id, 'face', f, Math.round(size), Math.round(size));
}
export async function loadArt(ids, onProgress) {
  let done = 0;
  const total = ids.length * 2;
  const get = (url) => loadPx(url).then((c) => { onProgress(++done / total); return trim(c); });
  await Promise.all(ids.map(async (id) => {
    const [p, g] = await Promise.all([get(`art/px/portrait_${id}.px`), get(`art/px/dragonart_${id}.px`)]);
    art[id] = { portrait: p, dragon: g };
  }));
}

// ---- Drawing kit -----------------------------------------------------------------------------
export function hexA(hex, a) {
  let h = hex.slice(1);
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  const n = parseInt(h.slice(0, 6), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
export function rrect(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
export function text(s, x, y, size, color = INK, align = 'center', weight = 600, shadow = null) {
  ctx.save(); ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (shadow) { ctx.shadowColor = shadow; ctx.shadowBlur = 6; ctx.shadowOffsetY = 1; }
  ctx.fillStyle = color; ctx.fillText(s, x, y); ctx.restore();
}
// Outlined title text: a soft dark halo under light letters reads on any background.
export function title(s, x, y, size, fill = '#fff', halo = 'rgba(60,40,90,0.45)', align = 'center') {
  ctx.save(); ctx.font = `800 ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.22; ctx.strokeStyle = halo; ctx.strokeText(s, x, y);
  ctx.fillStyle = fill; ctx.fillText(s, x, y); ctx.restore();
}
// Wraps CJK text by characters; returns the number of lines drawn.
export function wrap(s, x, y, maxW, size, color = INK2, lineH = size * 1.45, weight = 500, maxLines = 9) {
  ctx.save(); ctx.font = `${weight} ${size}px ${FONT}`;
  const lines = [];
  let cur = '';
  for (const ch of s) {
    if (ctx.measureText(cur + ch).width > maxW && cur) { lines.push(cur); cur = ch; } else cur += ch;
  }
  if (cur) lines.push(cur);
  ctx.restore();
  lines.slice(0, maxLines).forEach((l, i) => text(l, x, y + i * lineH, size, color, 'left', weight));
  return Math.min(lines.length, maxLines);
}
export function measure(s, size, weight = 600) {
  ctx.save(); ctx.font = `${weight} ${size}px ${FONT}`; const w = ctx.measureText(s).width; ctx.restore(); return w;
}
// Frosted white card with a soft drop shadow (no outline).
export function card(x, y, w, h, r = 16, a = 0.9, tint = null) {
  ctx.save();
  ctx.shadowColor = 'rgba(70,90,140,0.22)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
  ctx.fillStyle = `rgba(255,255,255,${a})`; rrect(x, y, w, h, r); ctx.fill();
  ctx.restore();
  if (tint) {
    ctx.save(); rrect(x, y, w, h, r); ctx.clip();
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, hexA(tint, 0.18)); g.addColorStop(1, hexA(tint, 0));
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h); ctx.restore();
  }
}
export const PAL = {
  gold: ['#ffd36b', '#f5a524'], jade: ['#6fe0bd', '#22b08a'], sky: ['#7cc4ff', '#3d8bff'],
  coral: ['#ff9e8a', '#ff6a5b'], violet: ['#c3a6ff', '#8b63ff'], pink: ['#ffb3d1', '#ff6fa8'],
  gray: ['#d9dee9', '#b3bbcc'], slate: ['#aab5cc', '#8592ad'],
};
// Glossy pill button with a soft shadow. colors = [top, bottom].
export function pill(label, x, y, w, h, colors, fn, enabled = true, sub = null, size = 15) {
  const c = enabled ? colors : PAL.gray;
  ctx.save();
  ctx.shadowColor = hexA(c[1], 0.45); ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, c[0]); g.addColorStop(1, c[1]);
  ctx.fillStyle = g; rrect(x, y, w, h, h / 2); ctx.fill();
  ctx.restore();
  ctx.save(); rrect(x, y, w, h, h / 2); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.28)'; rrect(x + 4, y + 2, w - 8, h * 0.42, h * 0.3); ctx.fill();
  ctx.restore();
  const tc = enabled ? '#fff' : '#f4f6fb', sh = enabled ? hexA(c[1], 0.9) : null;
  if (sub) {
    text(label, x + w / 2, y + h / 2 - 7, size - 1, tc, 'center', 800, sh);
    text(sub, x + w / 2, y + h / 2 + 9, 10, tc, 'center', 600, sh);
  } else text(label, x + w / 2, y + h / 2 + 0.5, size, tc, 'center', 800, sh);
  if (enabled && fn) addBtn(x, y, w, h, fn);
}
// Small round icon button (back arrow, pause, etc.).
export function roundBtn(x, y, r, draw, fn, color = '#fff') {
  ctx.save();
  ctx.shadowColor = 'rgba(70,90,140,0.25)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
  ctx.fillStyle = hexA(color, 0.92); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  draw(x, y, r);
  if (fn) addBtn(x - r - 4, y - r - 4, r * 2 + 8, r * 2 + 8, fn);
}
export function chip(s, x, y, color, size = 10, align = 'left') {
  const w = measure(s, size, 700) + 12, h = size + 8;
  const x0 = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  ctx.save(); ctx.fillStyle = hexA(color, 0.16); rrect(x0, y - h / 2, w, h, h / 2); ctx.fill(); ctx.restore();
  text(s, x0 + w / 2, y + 0.5, size, color, 'center', 700);
  return w;
}

// ---- Icons -----------------------------------------------------------------------------------
export const icon = {
  coin(x, y, r) {
    ctx.save();
    const g = ctx.createLinearGradient(0, y - r, 0, y + r);
    g.addColorStop(0, '#ffe38a'); g.addColorStop(1, '#f0a020');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(190,110,10,0.55)'; ctx.lineWidth = Math.max(1, r * 0.18);
    ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  },
  gem(x, y, r) {
    ctx.save();
    const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
    g.addColorStop(0, '#9ff3ff'); g.addColorStop(0.5, '#5aa8ff'); g.addColorStop(1, '#9a6bff');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.85, y - r * 0.25); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.85, y - r * 0.25); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.3, y - r * 0.25); ctx.lineTo(x, y + r * 0.2); ctx.lineTo(x - r * 0.3, y - r * 0.25); ctx.closePath(); ctx.fill();
    ctx.restore();
  },
  heart(x, y, r, color = '#ff5f7e') {
    ctx.save(); ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(x, y + r * 0.85);
    ctx.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.6, y - r * 1.1, x, y - r * 0.35);
    ctx.bezierCurveTo(x + r * 0.6, y - r * 1.1, x + r * 1.4, y - r * 0.1, x, y + r * 0.85);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.arc(x - r * 0.42, y - r * 0.3, r * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  },
  star(x, y, r, filled = true, color = '#ffc93c') {
    ctx.save(); ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.46 : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    if (filled) { ctx.fillStyle = color; ctx.shadowColor = hexA(color, 0.6); ctx.shadowBlur = 4; ctx.fill(); }
    else { ctx.fillStyle = 'rgba(140,150,175,0.25)'; ctx.fill(); }
    ctx.restore();
  },
  back(x, y, r) {
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x + r * 0.15, y - r * 0.42); ctx.lineTo(x - r * 0.3, y); ctx.lineTo(x + r * 0.15, y + r * 0.42); ctx.stroke(); ctx.restore();
  },
};
// Four-point sparkle.
export function sparkle(x, y, r, color, a = 1) {
  ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill(); ctx.restore();
}

// ---- Sky backdrop shared by loading, title and hub screens ------------------------------------
let skyCache = null, skyGen = -1;
function skyStatic() {
  if (skyCache && skyGen === view.gen) return skyCache;
  const c = document.createElement('canvas');
  c.width = W * view.RES; c.height = H * view.RES;
  const b = c.getContext('2d');
  b.scale(view.RES, view.RES);
  const g = b.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#8fd0ff'); g.addColorStop(0.45, '#cfeaff'); g.addColorStop(0.72, '#ffeccf'); g.addColorStop(1, '#ffd9b8');
  b.fillStyle = g; b.fillRect(0, 0, W, H);
  const sun = b.createRadialGradient(270, 150, 4, 270, 150, 170);
  sun.addColorStop(0, 'rgba(255,250,220,0.95)'); sun.addColorStop(0.25, 'rgba(255,240,200,0.5)'); sun.addColorStop(1, 'rgba(255,240,200,0)');
  b.fillStyle = sun; b.fillRect(0, 0, W, H);
  // far mountains
  const ridge = (y0, amp, color, seed) => {
    b.fillStyle = color; b.beginPath(); b.moveTo(0, H);
    for (let x = 0; x <= W; x += 6) {
      const y = y0 - amp * (0.55 * Math.sin(x / 47 + seed) + 0.3 * Math.sin(x / 19 + seed * 2.3) + 0.15 * Math.sin(x / 7 + seed));
      b.lineTo(x, y);
    }
    b.lineTo(W, H); b.closePath(); b.fill();
  };
  ridge(420, 46, 'rgba(176,170,230,0.55)', 1.2);
  ridge(460, 34, 'rgba(150,196,230,0.6)', 3.1);
  // near hills
  const hill = b.createLinearGradient(0, 470, 0, H);
  hill.addColorStop(0, '#a9e07c'); hill.addColorStop(1, '#6fc46a');
  b.fillStyle = hill; b.beginPath(); b.moveTo(0, H);
  for (let x = 0; x <= W; x += 6) b.lineTo(x, 500 - 22 * Math.sin(x / 70 + 0.6) - 8 * Math.sin(x / 23));
  b.lineTo(W, H); b.closePath(); b.fill();
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W, y = 515 + rnd() * 125;
    b.fillStyle = ['#ffffff', '#ffd6e8', '#fff2a8', '#c9f0ff'][i % 4];
    b.globalAlpha = 0.75; b.beginPath(); b.arc(x, y, 1.2 + rnd() * 1.3, 0, Math.PI * 2); b.fill();
  }
  b.globalAlpha = 1;
  skyCache = c; skyGen = view.gen;
  return c;
}
export function cloud(x, y, s, a = 0.9) {
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(x, y, 14 * s, 0, Math.PI * 2); ctx.arc(x + 16 * s, y - 8 * s, 17 * s, 0, Math.PI * 2);
  ctx.arc(x + 36 * s, y, 13 * s, 0, Math.PI * 2); ctx.arc(x + 18 * s, y + 5 * s, 15 * s, 0, Math.PI * 2);
  ctx.fill(); ctx.restore();
}
export function drawSky(time) {
  ctx.drawImage(skyStatic(), 0, 0, W, H);
  const drift = (time * 6) % (W + 120);
  cloud(((40 + drift) % (W + 120)) - 60, 92, 1.1, 0.85);
  cloud(((220 + drift * 0.7) % (W + 120)) - 60, 60, 0.8, 0.75);
  cloud(((130 + drift * 0.5) % (W + 120)) - 60, 210, 0.9, 0.6);
  cloud(((300 + drift * 0.85) % (W + 120)) - 60, 300, 0.7, 0.5);
}
