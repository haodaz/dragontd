import { loadPx, trim, crop, scaleTo } from './px.js';
import { DRAGONS, ENEMIES, MAX_WAVE, buildWave, hpScale } from './data.js';

// ---- Layout (logical pixels, portrait 9:16) --------------------------------------------------
const W = 360, H = 640;
const HUD = 44, CELL = 40, COLS = 9, ROWS = 13;
const FIELD_Y = HUD, FIELD_H = ROWS * CELL; // 520
const PANEL_Y = FIELD_Y + FIELD_H;          // 564
const PANEL_H = H - PANEL_Y;                // 76
const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif';

// Enemy path, in cell coordinates. Starts above the field and ends at the dragon heart.
const WAYPOINTS = [[1, -1.2], [1, 2], [7, 2], [7, 5], [1, 5], [1, 8], [7, 8], [7, 11], [4, 11], [4, 12]];
const cellCenter = (c, r) => [c * CELL + CELL / 2, FIELD_Y + r * CELL + CELL / 2];
const PATH = WAYPOINTS.map(([c, r]) => cellCenter(c, r));
const SEGS = [];
let PATH_LEN = 0;
for (let i = 0; i < PATH.length - 1; i++) {
  const [x0, y0] = PATH[i], [x1, y1] = PATH[i + 1];
  const len = Math.hypot(x1 - x0, y1 - y0);
  SEGS.push({ x0, y0, x1, y1, len, start: PATH_LEN });
  PATH_LEN += len;
}
const pathCells = new Set();
for (let i = 0; i < WAYPOINTS.length - 1; i++) {
  let [c, r] = WAYPOINTS[i].map(Math.round);
  const [c1, r1] = WAYPOINTS[i + 1].map(Math.round);
  for (;;) {
    if (r >= 0) pathCells.add(c + ',' + r);
    if (c === c1 && r === r1) break;
    c += Math.sign(c1 - c); r += Math.sign(r1 - r);
  }
}
function posAt(d) {
  if (d <= 0) return [SEGS[0].x0, SEGS[0].y0];
  for (const s of SEGS) {
    if (d <= s.start + s.len) {
      const t = (d - s.start) / s.len;
      return [s.x0 + (s.x1 - s.x0) * t, s.y0 + (s.y1 - s.y0) * t];
    }
  }
  const s = SEGS[SEGS.length - 1];
  return [s.x1, s.y1];
}

// ---- Canvas ----------------------------------------------------------------------------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let RES = 2, fit = 1, offX = 0, offY = 0;
function resize() {
  const vw = window.innerWidth, vh = window.innerHeight;
  fit = Math.min(vw / W, vh / H);
  const dpr = window.devicePixelRatio || 1;
  RES = Math.min(3, Math.max(1, Math.ceil(dpr * fit * 4) / 4));
  canvas.width = Math.round(W * RES); canvas.height = Math.round(H * RES);
  canvas.style.width = W * fit + 'px'; canvas.style.height = H * fit + 'px';
  offX = (vw - W * fit) / 2; offY = (vh - H * fit) / 2;
  canvas.style.left = offX + 'px'; canvas.style.top = offY + 'px';
  bg = null;
}
window.addEventListener('resize', resize);

// ---- Art -------------------------------------------------------------------------------------
const art = {}; // id -> { portrait, dragon } full-size trimmed canvases
const cache = new Map();
function scaled(id, key, src, lw, lh) {
  const k = `${id}|${key}|${lw}|${lh}|${RES}`;
  let c = cache.get(k);
  if (!c) { c = scaleTo(src, lw * RES, lh * RES); cache.set(k, c); }
  return c;
}
function fig(d) { // human form standing on a cell
  const p = art[d.id].portrait, h = 70, w = Math.round(h * p.width / p.height);
  return { img: scaled(d.id, 'fig', p, w, h), w, h };
}
function dragonFig(d, lw = 100) {
  const p = art[d.id].dragon, h = Math.round(lw * p.height / p.width);
  return { img: scaled(d.id, 'dfig', p, lw, h), w: lw, h };
}
function face(d, size) {
  let f = art[d.id].face;
  if (!f) {
    const p = art[d.id].portrait, s = Math.round(p.width * 0.56);
    f = art[d.id].face = crop(p, Math.round((p.width - s) / 2), Math.round(p.height * 0.015), s, s);
  }
  return scaled(d.id, 'face', f, size, size);
}

async function loadArt(onProgress) {
  let done = 0;
  const total = DRAGONS.length * 2;
  await Promise.all(DRAGONS.map(async (d) => {
    const [p, g] = await Promise.all([
      loadPx(`art/px/portrait_${d.id}.px`).then((c) => { onProgress(++done / total); return trim(c); }),
      loadPx(`art/px/dragonart_${d.id}.px`).then((c) => { onProgress(++done / total); return trim(c); }),
    ]);
    art[d.id] = { portrait: p, dragon: g };
  }));
}

// ---- State -----------------------------------------------------------------------------------
let S;
function newGame() {
  S = {
    mode: 'play', gold: 260, lives: 20, wave: 0, waveActive: false,
    spawnQ: [], spawnT: 0, enemies: [], towers: [], fx: [], projs: [], texts: [],
    placing: null, selected: null, speed: 1, paused: false, cutin: null, time: 0, hint: '点下面的龙娘，再点空地把她放上去',
  };
}
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage may be unavailable */ } },
};
let best = Number(store.get('dragontd.best') || 0);

function towerAt(c, r) { return S.towers.find((t) => t.c === c && t.r === r); }
function stat(t, k) {
  const d = t.def;
  const base = t.awakened ? (d.dragon[k] ?? d[k]) : d[k];
  if (base === undefined) return undefined;
  if (k === 'dmg' || k === 'dps') return base * (t.awakened ? 1 : 1 + 0.45 * (t.lv - 1));
  if (k === 'range') return base * (t.awakened ? 1 : 1 + 0.07 * (t.lv - 1));
  return base;
}
const upCost = (t) => Math.round(t.def.cost * (0.7 + 0.3 * t.lv));
const awakenCost = (t) => Math.round(t.def.cost * 2.2);
const sellValue = (t) => Math.round(t.spent * 0.6);

function startWave() {
  if (S.waveActive || S.wave >= MAX_WAVE && S.mode !== 'endless') return;
  S.wave++;
  S.waveActive = true;
  S.hint = '';
  const q = [];
  for (const [type, count, gap] of buildWave(S.wave)) for (let i = 0; i < count; i++) q.push({ type, gap });
  // interleave groups a little so waves feel mixed
  q.sort((a, b) => (a.type === 'boss') - (b.type === 'boss'));
  S.spawnQ = q; S.spawnT = 0.3;
}

function spawn(type) {
  const e = ENEMIES[type], m = hpScale(S.wave);
  S.enemies.push({
    type, def: e, hp: e.hp * m, max: e.hp * m, d: -10, x: PATH[0][0], y: PATH[0][1],
    slowF: 0, slowT: 0, burn: 0, burnT: 0, vulnT: 0, vuln: 0, hit: 0, wob: Math.random() * 6,
  });
}

function damage(e, amt, pierce = 0) {
  if (e.hp <= 0) return;
  const armor = Math.max(0, (e.def.armor || 0) - pierce);
  const v = amt * (1 + (e.vulnT > 0 ? e.vuln : 0)) - armor;
  e.hp -= Math.max(1, v);
  e.hit = 0.12;
  if (e.hp <= 0) {
    S.gold += e.def.gold;
    S.texts.push({ x: e.x, y: e.y - 10, s: '+' + e.def.gold, t: 0, color: '#ffd45a' });
    burst(e.x, e.y, e.def.color, 10);
  }
}

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 70;
    S.fx.push({ k: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: 0.35 + Math.random() * 0.3, color });
  }
}

function inRange(t, range) {
  return S.enemies.filter((e) => e.hp > 0 && e.d > 0 && Math.hypot(e.x - t.x, e.y - t.y) <= range);
}
function firstIn(list) { return list.reduce((a, b) => (!a || b.d > a.d ? b : a), null); }

function fire(t) {
  const d = t.def, range = stat(t, 'range'), dmg = stat(t, 'dmg');
  const list = inRange(t, range);
  if (d.kind === 'shadow') {
    if (!list.length) return false;
    const dps = stat(t, 'dps'), vuln = t.awakened ? d.dragon.vuln : 0;
    for (const e of list) { damage(e, dps * stat(t, 'rate')); if (vuln) { e.vuln = vuln; e.vulnT = 0.7; } }
    S.fx.push({ k: 'ring', x: t.x, y: t.y, r: range, t: 0, life: 0.5, color: d.color });
    return true;
  }
  const tgt = firstIn(list);
  if (!tgt) return false;
  t.face = tgt.x < t.x ? -1 : 1;
  if (d.kind === 'spear') {
    const hits = t.awakened ? d.dragon.hits : 1;
    const sorted = list.sort((a, b) => b.d - a.d).slice(0, hits);
    for (const e of sorted) {
      damage(e, dmg);
      S.fx.push({ k: 'line', x0: t.x, y0: t.y - 10, x1: e.x, y1: e.y, t: 0, life: 0.14, color: d.color, w: t.awakened ? 4 : 2.5 });
    }
  } else if (d.kind === 'gun') {
    const n = t.awakened ? d.dragon.pierce : 1;
    const sorted = list.sort((a, b) => b.d - a.d).slice(0, n);
    for (const e of sorted) {
      damage(e, dmg, stat(t, 'armorPierce'));
      S.fx.push({ k: 'line', x0: t.x, y0: t.y - 14, x1: e.x, y1: e.y, t: 0, life: 0.22, color: d.color, w: t.awakened ? 5 : 3 });
      burst(e.x, e.y, d.color, 6);
    }
  } else if (d.kind === 'thunder') {
    let cur = tgt; const hit = new Set([cur]); let px = t.x, py = t.y - 20;
    const n = stat(t, 'chain');
    for (let i = 0; i < n && cur; i++) {
      damage(cur, dmg * Math.pow(0.85, i));
      S.fx.push({ k: 'bolt', pts: zigzag(px, py, cur.x, cur.y), t: 0, life: 0.18, color: d.color });
      px = cur.x; py = cur.y;
      const next = S.enemies.filter((e) => e.hp > 0 && !hit.has(e) && Math.hypot(e.x - px, e.y - py) < 70);
      cur = next.sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py))[0];
      if (cur) hit.add(cur);
    }
  } else { // fire, ice: travelling projectile with splash
    S.projs.push({ x: t.x, y: t.y - 18, tgt, tx: tgt.x, ty: tgt.y, speed: d.kind === 'fire' ? 230 : 280, tower: t, dmg });
  }
  return true;
}

function zigzag(x0, y0, x1, y1) {
  const pts = [[x0, y0]], n = 6;
  for (let i = 1; i < n; i++) {
    const f = i / n;
    pts.push([x0 + (x1 - x0) * f + (Math.random() - 0.5) * 14, y0 + (y1 - y0) * f + (Math.random() - 0.5) * 14]);
  }
  pts.push([x1, y1]);
  return pts;
}

function landProj(p) {
  const t = p.tower, d = t.def, splash = stat(t, 'splash');
  for (const e of S.enemies) {
    if (e.hp <= 0 || Math.hypot(e.x - p.tx, e.y - p.ty) > splash) continue;
    damage(e, p.dmg);
    if (d.kind === 'ice') { const s = stat(t, 'slow'); if (s >= e.slowF || e.slowT <= 0) { e.slowF = s; e.slowT = stat(t, 'slowTime'); } }
    if (d.kind === 'fire' && t.awakened) { e.burn = d.dragon.burn; e.burnT = 2; }
  }
  S.fx.push({ k: 'ring', x: p.tx, y: p.ty, r: splash, t: 0, life: 0.3, color: d.color, fill: true });
  burst(p.tx, p.ty, d.color, 8);
}

// ---- Update ----------------------------------------------------------------------------------
function update(dt) {
  S.time += dt;
  if (S.cutin) { S.cutin.t += dt; if (S.cutin.t > 1.9) S.cutin = null; dt *= 0.12; }
  if (S.mode !== 'play' && S.mode !== 'endless') return;
  if (S.paused) return;
  dt *= S.speed;

  if (S.waveActive && S.spawnQ.length) {
    S.spawnT -= dt;
    if (S.spawnT <= 0) { const s = S.spawnQ.shift(); spawn(s.type); S.spawnT = s.gap; }
  }

  for (const e of S.enemies) {
    if (e.hp <= 0) continue;
    if (e.slowT > 0) e.slowT -= dt; else e.slowF = 0;
    if (e.vulnT > 0) e.vulnT -= dt;
    if (e.burnT > 0) { e.burnT -= dt; damage(e, e.burn * dt); }
    if (e.def.regen && e.hp > 0) e.hp = Math.min(e.max, e.hp + e.def.regen * dt * hpScale(S.wave));
    if (e.hit > 0) e.hit -= dt;
    e.d += e.def.speed * (1 - e.slowF) * dt;
    [e.x, e.y] = posAt(e.d);
    if (e.d >= PATH_LEN) {
      e.hp = 0; e.leaked = true;
      S.lives -= e.def.lives;
      S.fx.push({ k: 'ring', x: e.x, y: e.y, r: 40, t: 0, life: 0.4, color: '#ff3d6e' });
      S.shake = 0.3;
    }
  }
  S.enemies = S.enemies.filter((e) => e.hp > 0);

  for (const t of S.towers) {
    t.cd -= dt;
    if (t.cd <= 0 && fire(t)) { t.cd = stat(t, 'rate'); t.recoil = 0.12; }
    if (t.recoil > 0) t.recoil -= dt;
  }

  for (const p of S.projs) {
    if (p.tgt.hp > 0) { p.tx = p.tgt.x; p.ty = p.tgt.y; }
    const dx = p.tx - p.x, dy = p.ty - p.y, dist = Math.hypot(dx, dy), step = p.speed * dt;
    if (dist <= step) { landProj(p); p.done = true; } else { p.x += dx / dist * step; p.y += dy / dist * step; }
  }
  S.projs = S.projs.filter((p) => !p.done);

  for (const f of S.fx) { f.t += dt; if (f.k === 'spark') { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.92; f.vy *= 0.92; } }
  S.fx = S.fx.filter((f) => f.t < f.life);
  for (const x of S.texts) { x.t += dt; x.y -= 22 * dt; }
  S.texts = S.texts.filter((x) => x.t < 0.9);
  if (S.shake > 0) S.shake -= dt;

  if (S.lives <= 0) { S.lives = 0; end(false); return; }
  if (S.waveActive && !S.spawnQ.length && !S.enemies.length) {
    S.waveActive = false;
    const bonus = 25 + 4 * S.wave;
    S.gold += bonus;
    S.texts.push({ x: W / 2, y: FIELD_Y + FIELD_H / 2, s: `第 ${S.wave} 波守住了  +${bonus}`, t: 0, color: '#ffe9a8', big: true });
    if (S.wave > best) { best = S.wave; store.set('dragontd.best', String(best)); }
    if (S.wave >= MAX_WAVE && S.mode === 'play') end(true);
  }
}

function end(win) {
  S.mode = win ? 'win' : 'over';
  if (S.wave > best) { best = S.wave; store.set('dragontd.best', String(best)); }
}

// ---- Input -----------------------------------------------------------------------------------
let scene = 'loading'; // loading | title | game
let buttons = [];
function addBtn(x, y, w, h, fn) { buttons.push({ x, y, w, h, fn }); }

canvas.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  const x = (ev.clientX - offX) / fit, y = (ev.clientY - offY) / fit;
  const b = [...buttons].reverse().find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  if (b) { b.fn(); return; }
  if (scene === 'game') tapField(x, y);
});

function tapField(x, y) {
  if (S.mode !== 'play' && S.mode !== 'endless') return;
  if (y < FIELD_Y || y >= PANEL_Y) return;
  const c = Math.floor(x / CELL), r = Math.floor((y - FIELD_Y) / CELL);
  const t = towerAt(c, r);
  if (t) { S.selected = S.selected === t ? null : t; S.placing = null; return; }
  if (S.placing) {
    const d = S.placing;
    if (pathCells.has(c + ',' + r) || (c === 4 && r === 12)) { S.hint = '路上不能放'; return; }
    if (S.gold < d.cost) { S.hint = '金币不够'; return; }
    S.gold -= d.cost;
    const [cx, cy] = cellCenter(c, r);
    S.towers.push({ def: d, c, r, x: cx, y: cy, lv: 1, awakened: false, spent: d.cost, cd: 0, face: 1, recoil: 0, born: S.time });
    S.fx.push({ k: 'ring', x: cx, y: cy, r: 30, t: 0, life: 0.4, color: d.color });
    S.hint = S.wave === 0 ? '放好了就点右上角「开战」' : '';
    if (S.gold < d.cost) S.placing = null;
    return;
  }
  S.selected = null;
}

// ---- Drawing helpers (star-line style: light instead of boxes) --------------------------------
function glowLine(x0, y0, x1, y1, color, a = 1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = g; ctx.lineWidth = 1.2;
  ctx.shadowColor = color; ctx.shadowBlur = 6;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.restore();
}
function star4(x, y, r, color, a = 1) {
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = r * 2;
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill(); ctx.restore();
}
function text(s, x, y, size, color, align = 'center', glow = null, weight = 600) {
  ctx.save(); ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 8; }
  ctx.fillStyle = color; ctx.fillText(s, x, y); ctx.restore();
}
function button(label, x, y, w, h, color, fn, enabled = true, sub = null) {
  ctx.save();
  const g = ctx.createRadialGradient(x + w / 2, y + h / 2, 2, x + w / 2, y + h / 2, w * 0.7);
  g.addColorStop(0, enabled ? hexA(color, 0.22) : 'rgba(255,255,255,0.04)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h); ctx.restore();
  glowLine(x, y + h - 1, x + w, y + h - 1, enabled ? color : '#666', enabled ? 1 : 0.4);
  if (sub) {
    text(label, x + w / 2, y + h / 2 - 6, 13, enabled ? '#fff' : '#888', 'center', enabled ? color : null);
    text(sub, x + w / 2, y + h / 2 + 9, 10, enabled ? color : '#777');
  } else text(label, x + w / 2, y + h / 2, 14, enabled ? '#fff' : '#888', 'center', enabled ? color : null);
  if (enabled) addBtn(x, y, w, h, fn);
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

// Static field, drawn once per resolution.
let bg = null;
function drawBackground() {
  if (bg) return bg;
  bg = document.createElement('canvas');
  bg.width = W * RES; bg.height = H * RES;
  const b = bg.getContext('2d');
  b.scale(RES, RES);
  const g = b.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b1020'); g.addColorStop(0.5, '#0f1a24'); g.addColorStop(1, '#0a0e18');
  b.fillStyle = g; b.fillRect(0, 0, W, H);
  // ground tiles
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x = c * CELL, y = FIELD_Y + r * CELL;
    if (pathCells.has(c + ',' + r)) continue;
    b.fillStyle = (c + r) % 2 ? 'rgba(60,110,90,0.10)' : 'rgba(60,110,90,0.06)';
    b.fillRect(x, y, CELL, CELL);
    for (let i = 0; i < 3; i++) {
      b.fillStyle = `rgba(140,220,180,${0.05 + rnd() * 0.08})`;
      b.fillRect(x + rnd() * CELL, y + rnd() * CELL, 1.5, 1.5);
    }
  }
  // road
  b.lineCap = 'round'; b.lineJoin = 'round';
  b.strokeStyle = '#1c2230'; b.lineWidth = CELL - 4;
  b.beginPath(); PATH.forEach(([x, y], i) => (i ? b.lineTo(x, y) : b.moveTo(x, y))); b.stroke();
  b.strokeStyle = '#262d3e'; b.lineWidth = CELL - 12; b.stroke();
  for (let i = 0; i < 260; i++) {
    const [x, y] = posAt(rnd() * PATH_LEN);
    b.fillStyle = `rgba(170,180,210,${0.04 + rnd() * 0.06})`;
    b.fillRect(x + (rnd() - 0.5) * 26, y + (rnd() - 0.5) * 26, 2 + rnd() * 3, 1.5);
  }
  b.save(); b.strokeStyle = 'rgba(122,92,255,0.18)'; b.lineWidth = 1; b.setLineDash([2, 8]);
  b.shadowColor = '#7a5cff'; b.shadowBlur = 6;
  b.beginPath(); PATH.forEach(([x, y], i) => (i ? b.lineTo(x, y) : b.moveTo(x, y))); b.stroke(); b.restore();
  return bg;
}

function drawHeart(x, y) {
  const p = 1 + Math.sin(S.time * 3) * 0.06;
  ctx.save();
  const g = ctx.createRadialGradient(x, y, 2, x, y, 34);
  g.addColorStop(0, 'rgba(255,120,150,0.55)'); g.addColorStop(1, 'rgba(255,60,110,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.fill();
  ctx.translate(x, y); ctx.scale(p, p);
  ctx.fillStyle = '#ff6d8f'; ctx.shadowColor = '#ff3d6e'; ctx.shadowBlur = 16;
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(10, 0); ctx.lineTo(0, 15); ctx.lineTo(-10, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd6e0'; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(4, -1); ctx.lineTo(0, 4); ctx.lineTo(-3, -1); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawEnemy(e) {
  const d = e.def, bob = Math.sin(S.time * 8 + e.wob) * 1.5;
  ctx.save(); ctx.translate(e.x, e.y + bob);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(0, d.r * 0.8 - bob, d.r, d.r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = d.color; ctx.shadowBlur = e.type === 'boss' ? 18 : 8;
  ctx.fillStyle = e.hit > 0 ? '#fff' : d.color;
  ctx.beginPath();
  if (e.type === 'brute') { ctx.moveTo(-d.r, d.r * 0.6); ctx.lineTo(-d.r * 0.8, -d.r * 0.7); ctx.lineTo(0, -d.r); ctx.lineTo(d.r * 0.8, -d.r * 0.7); ctx.lineTo(d.r, d.r * 0.6); ctx.closePath(); }
  else if (e.type === 'runner') { ctx.moveTo(0, -d.r * 1.2); ctx.lineTo(d.r, d.r * 0.8); ctx.lineTo(-d.r, d.r * 0.8); ctx.closePath(); }
  else if (e.type === 'boss') {
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + S.time; const rr = i % 2 ? d.r * 0.75 : d.r * 1.1; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath();
  } else ctx.arc(0, 0, d.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  // eyes
  ctx.fillStyle = e.slowT > 0 ? '#bdf0ff' : '#fff3b0';
  const ey = -d.r * 0.15, ex = d.r * 0.35, er = Math.max(1.5, d.r * 0.16);
  ctx.beginPath(); ctx.arc(-ex, ey, er, 0, Math.PI * 2); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
  if (e.slowT > 0) { ctx.strokeStyle = 'rgba(160,230,255,0.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, d.r + 3, 0, Math.PI * 2); ctx.stroke(); }
  if (e.burnT > 0) star4((Math.random() - 0.5) * d.r, -d.r - 2, 3, '#ff8a3d');
  if (e.vulnT > 0) { ctx.strokeStyle = 'rgba(183,124,255,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, d.r + 5, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
  if (e.hp < e.max) {
    const w = d.r * 2 + 4, x = e.x - w / 2, y = e.y - d.r - 8;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x, y, w, 3);
    ctx.fillStyle = e.hp / e.max > 0.5 ? '#7dff9a' : e.hp / e.max > 0.25 ? '#ffd45a' : '#ff5a6e';
    ctx.fillRect(x, y, w * Math.max(0, e.hp / e.max), 3);
  }
}

function drawTower(t) {
  const d = t.def, sel = S.selected === t;
  const groundY = t.y + CELL / 2 - 4;
  // glowing base
  ctx.save();
  const g = ctx.createRadialGradient(t.x, groundY, 1, t.x, groundY, 20);
  g.addColorStop(0, hexA(d.color, sel ? 0.6 : 0.35)); g.addColorStop(1, hexA(d.color, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(t.x, groundY, 20, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  const pop = Math.min(1, (S.time - t.born) / 0.25);
  const kick = t.recoil > 0 ? 1.5 : 0;
  ctx.save();
  if (t.awakened) {
    const f = dragonFig(d, 80);
    const hover = Math.sin(S.time * 2.4 + t.c) * 3;
    ctx.translate(t.x, groundY - 8 + hover);
    ctx.scale((d.faces === 'R' ? 1 : -1) * t.face * pop, pop); // turn the dragon toward its target
    ctx.shadowColor = d.color; ctx.shadowBlur = 12;
    ctx.drawImage(f.img, -f.w / 2, -f.h, f.w, f.h);
  } else {
    const f = fig(d);
    ctx.translate(t.x, groundY + kick);
    ctx.scale(pop, pop);
    ctx.drawImage(f.img, -f.w / 2, -f.h, f.w, f.h);
  }
  ctx.restore();
  // level stars
  const n = t.awakened ? 4 : t.lv;
  for (let i = 0; i < n; i++) star4(t.x - (n - 1) * 4 + i * 8, groundY + 5, t.awakened ? 3 : 2.4, t.awakened ? '#ffe9a8' : d.color);
}

function drawFx() {
  for (const f of S.fx) {
    const a = 1 - f.t / f.life;
    ctx.save(); ctx.globalAlpha = a;
    if (f.k === 'spark') { ctx.fillStyle = f.color; ctx.fillRect(f.x - 1, f.y - 1, 2.5, 2.5); }
    else if (f.k === 'ring') {
      const r = f.r * (f.fill ? 0.4 + 0.6 * (f.t / f.life) : 1);
      ctx.strokeStyle = f.color; ctx.lineWidth = 2; ctx.shadowColor = f.color; ctx.shadowBlur = 10;
      if (f.fill) { ctx.fillStyle = hexA(f.color, 0.25 * a); ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, Math.PI * 2); ctx.fill(); }
      ctx.beginPath(); ctx.arc(f.x, f.y, r * (f.fill ? 1 : 0.85 + 0.15 * (f.t / f.life)), 0, Math.PI * 2); ctx.stroke();
    } else if (f.k === 'line') {
      ctx.strokeStyle = f.color; ctx.lineWidth = f.w; ctx.lineCap = 'round'; ctx.shadowColor = f.color; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.moveTo(f.x0, f.y0); ctx.lineTo(f.x1, f.y1); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = f.w * 0.35; ctx.stroke();
    } else if (f.k === 'bolt') {
      ctx.strokeStyle = f.color; ctx.lineWidth = 2.5; ctx.shadowColor = f.color; ctx.shadowBlur = 12; ctx.lineJoin = 'round';
      ctx.beginPath(); f.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.restore();
  }
  for (const p of S.projs) {
    const c = p.tower.def.color;
    ctx.save(); ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.tower.awakened ? 6 : 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  for (const x of S.texts) {
    ctx.save(); ctx.globalAlpha = 1 - x.t / 0.9;
    text(x.s, x.x, x.y, x.big ? 16 : 11, x.color, 'center', x.big ? '#ffb347' : null, 700);
    ctx.restore();
  }
}

function drawHud() {
  ctx.fillStyle = 'rgba(8,10,20,0.75)'; ctx.fillRect(0, 0, W, HUD);
  glowLine(0, HUD - 0.5, W, HUD - 0.5, '#7a5cff', 0.7);
  star4(14, 22, 5, '#ff6d8f'); text(String(S.lives), 24, 22, 15, '#fff', 'left', '#ff6d8f', 700);
  star4(66, 22, 5, '#ffd45a'); text(String(S.gold), 76, 22, 15, '#fff', 'left', '#ffd45a', 700);
  text(S.mode === 'endless' ? `第 ${S.wave} 波` : `第 ${S.wave}/${MAX_WAVE} 波`, 162, 22, 13, '#cfd8ff', 'center');
  button(S.paused ? '继续' : '暂停', 206, 6, 44, 32, '#8fd8ff', () => (S.paused = !S.paused));
  button(S.speed === 1 ? '1×' : '2×', 252, 6, 36, 32, '#8fd8ff', () => (S.speed = S.speed === 1 ? 2 : 1));
  const canStart = !S.waveActive && (S.mode === 'endless' || S.wave < MAX_WAVE);
  if (canStart) {
    const pulse = 0.6 + 0.4 * Math.sin(S.time * 5);
    ctx.save(); ctx.globalAlpha = pulse; star4(352, 10, 3, '#ffd45a'); ctx.restore();
  }
  button(S.waveActive ? '战斗中' : '开战', 292, 6, 64, 32, '#ffd45a', startWave, canStart);
}

function drawPanel() {
  ctx.fillStyle = 'rgba(8,10,20,0.85)'; ctx.fillRect(0, PANEL_Y, W, PANEL_H);
  glowLine(0, PANEL_Y + 0.5, W, PANEL_Y + 0.5, '#7a5cff', 0.7);
  const t = S.selected;
  if (t) return drawTowerInfo(t);
  const cw = W / DRAGONS.length;
  DRAGONS.forEach((d, i) => {
    const x = i * cw, y = PANEL_Y, ok = S.gold >= d.cost, on = S.placing === d;
    if (on) {
      const g = ctx.createRadialGradient(x + cw / 2, y + 28, 2, x + cw / 2, y + 28, 40);
      g.addColorStop(0, hexA(d.color, 0.45)); g.addColorStop(1, hexA(d.color, 0));
      ctx.fillStyle = g; ctx.fillRect(x, y, cw, PANEL_H);
    }
    ctx.save(); ctx.globalAlpha = ok ? 1 : 0.35;
    const s = 44;
    ctx.save(); ctx.beginPath(); ctx.arc(x + cw / 2, y + 27, s / 2, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(face(d, s), x + cw / 2 - s / 2, y + 5, s, s); ctx.restore();
    ctx.strokeStyle = hexA(d.color, on ? 1 : 0.6); ctx.lineWidth = on ? 2 : 1; ctx.shadowColor = d.color; ctx.shadowBlur = on ? 10 : 4;
    ctx.beginPath(); ctx.arc(x + cw / 2, y + 27, s / 2, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    text(d.name, x + cw / 2, y + 57, 11, ok ? '#fff' : '#777', 'center', on ? d.color : null);
    text(String(d.cost), x + cw / 2, y + 69, 10, ok ? '#ffd45a' : '#776a44');
    addBtn(x, y, cw, PANEL_H, () => { S.placing = S.placing === d ? null : d; S.selected = null; if (S.placing) S.hint = `${d.name}：${d.desc}`; });
  });
}

function drawTowerInfo(t) {
  const d = t.def, y = PANEL_Y;
  ctx.save(); ctx.beginPath(); ctx.arc(34, y + 38, 28, 0, Math.PI * 2); ctx.clip();
  ctx.drawImage(face(d, 56), 6, y + 10, 56, 56); ctx.restore();
  ctx.save(); ctx.strokeStyle = d.color; ctx.shadowColor = d.color; ctx.shadowBlur = 8; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(34, y + 38, 28, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  text(`${d.name}  ·  ${t.awakened ? '龙形态' : 'Lv.' + t.lv}`, 72, y + 14, 13, '#fff', 'left', d.color, 700);
  text(t.awakened ? d.dragon.desc : d.epithet, 72, y + 31, 10, '#b9c2e0', 'left');
  const bw = 92;
  if (!t.awakened && t.lv < 3) {
    const c = upCost(t);
    button('升级', 70, y + 42, bw, 32, d.color, () => { if (S.gold >= c) { S.gold -= c; t.spent += c; t.lv++; S.fx.push({ k: 'ring', x: t.x, y: t.y, r: 26, t: 0, life: 0.4, color: d.color }); } }, S.gold >= c, String(c));
  } else if (!t.awakened) {
    const c = awakenCost(t);
    button('化龙', 70, y + 42, bw, 32, '#ffd45a', () => { if (S.gold >= c) awaken(t, c); }, S.gold >= c, String(c));
  } else text('已化龙', 70 + bw / 2, y + 58, 12, '#ffe9a8', 'center', '#ffb347');
  button('出售', 166, y + 42, bw, 32, '#ff8a9a', () => { S.gold += sellValue(t); S.towers = S.towers.filter((x) => x !== t); S.selected = null; }, true, '+' + sellValue(t));
  button('关闭', 262, y + 42, bw - 4, 32, '#8fd8ff', () => (S.selected = null));
  // range ring on field
  const r = stat(t, 'range');
  ctx.save(); ctx.strokeStyle = hexA(d.color, 0.7); ctx.shadowColor = d.color; ctx.shadowBlur = 8; ctx.setLineDash([4, 6]);
  ctx.beginPath(); ctx.arc(t.x, t.y, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
}

function awaken(t, c) {
  S.gold -= c; t.spent += c; t.awakened = true; t.cd = 0;
  S.cutin = { def: t.def, t: 0 };
  burst(t.x, t.y, t.def.color, 30);
  S.fx.push({ k: 'ring', x: t.x, y: t.y, r: 60, t: 0, life: 0.8, color: '#ffe9a8' });
}

function drawCutin() {
  const c = S.cutin, d = c.def, t = c.t;
  const inA = Math.min(1, t / 0.25), outA = t > 1.6 ? 1 - (t - 1.6) / 0.3 : 1, a = Math.max(0, inA * outA);
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(4,4,12,0.7)'; ctx.fillRect(0, 0, W, H);
  const cy = H * 0.42;
  const g = ctx.createLinearGradient(0, cy - 110, 0, cy + 110);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, hexA(d.color, 0.35)); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, cy - 110, W, 220);
  glowLine(0, cy - 100, W, cy - 100, d.color); glowLine(0, cy + 100, W, cy + 100, d.color);
  // human form fades out on the left while the dragon sweeps in from the right
  const p = art[d.id].portrait, ph = 230, pw = ph * p.width / p.height;
  ctx.save(); ctx.globalAlpha = a * Math.max(0, 1 - t / 0.9);
  ctx.drawImage(scaled(d.id, 'cut', p, Math.round(pw), ph), 10 - t * 30, cy - ph / 2 - 10, pw, ph); ctx.restore();
  const ease = 1 - Math.pow(1 - Math.min(1, t / 0.7), 3);
  const df = dragonFig(d, 330);
  ctx.save(); ctx.shadowColor = d.color; ctx.shadowBlur = 24;
  ctx.drawImage(df.img, W - ease * (W - 15) - 0 + (t > 0.7 ? -(t - 0.7) * 12 : 0), cy - df.h / 2, df.w, df.h); ctx.restore();
  for (let i = 0; i < 8; i++) star4((i * 53 + t * 90) % W, cy + Math.sin(i * 2.1 + t * 3) * 90, 2 + (i % 3), '#fff', 0.8);
  text('化 龙', W / 2, cy + 128, 30, '#fff', 'center', d.color, 800);
  text(`${d.name} · ${d.epithet}`, W / 2, cy + 158, 13, '#ffe9a8', 'center', d.color);
  ctx.restore();
}

function drawEnd() {
  ctx.fillStyle = 'rgba(4,4,12,0.78)'; ctx.fillRect(0, 0, W, H);
  const win = S.mode === 'win';
  text(win ? '龙心守住了' : '龙心失守', W / 2, 200, 30, '#fff', 'center', win ? '#ffd45a' : '#ff3d6e', 800);
  text(win ? `二十波全部挡下，剩余 ${S.lives} 点生命` : `撑到了第 ${S.wave} 波`, W / 2, 245, 14, '#cfd8ff');
  text(`最好成绩：第 ${best} 波`, W / 2, 272, 12, '#8f98b8');
  const shown = S.towers.slice(0, 6);
  shown.forEach((t, i) => {
    const s = 44, x = W / 2 - (shown.length * 50) / 2 + i * 50 + 3;
    ctx.drawImage(face(t.def, s), x, 300, s, s);
  });
  if (win) button('继续无尽模式', W / 2 - 80, 380, 160, 44, '#ffd45a', () => { S.mode = 'endless'; });
  button('再来一局', W / 2 - 80, win ? 436 : 380, 160, 44, '#8fd8ff', () => newGame());
  button('回到标题', W / 2 - 80, win ? 492 : 436, 160, 44, '#b77cff', () => { scene = 'title'; });
}

function drawTitle(now) {
  ctx.drawImage(drawBackground(), 0, 0, W, H);
  ctx.fillStyle = 'rgba(4,6,14,0.72)'; ctx.fillRect(0, 0, W, H);
  const t = now / 1000;
  for (let i = 0; i < 24; i++) star4((i * 97) % W, (i * 61 + t * 8 * (1 + i % 3)) % H, 1 + (i % 3) * 0.6, '#cfe8ff', 0.3 + 0.3 * Math.sin(t * 2 + i));
  text('龙心守卫', W / 2, 92, 40, '#fff', 'center', '#ffb347', 800);
  glowLine(60, 122, W - 60, 122, '#ffd45a');
  text('和龙娘们一起，守住龙心', W / 2, 142, 13, '#cfd8ff');
  // fan of human-form portraits, the middle one swapping to her dragon form
  const n = DRAGONS.length, ph = 190;
  DRAGONS.forEach((d, i) => {
    const p = art[d.id].portrait, pw = Math.round(ph * p.width / p.height);
    const x = 22 + i * ((W - 44 - pw * 0.55) / (n - 1)), y = 160 + Math.abs(i - (n - 1) / 2) * 10;
    ctx.save(); ctx.globalAlpha = 0.95;
    ctx.drawImage(scaled(d.id, 'title', p, pw, ph), x - pw * 0.22, y, pw, ph);
    ctx.restore();
  });
  const k = Math.floor(t / 2.5) % n, d = DRAGONS[k], df = dragonFig(d, 210);
  const fa = Math.min(1, (t % 2.5) / 0.4) * Math.min(1, (2.5 - (t % 2.5)) / 0.4);
  ctx.save(); ctx.globalAlpha = fa; ctx.shadowColor = d.color; ctx.shadowBlur = 20;
  ctx.drawImage(df.img, W / 2 - df.w / 2, 372, df.w, df.h); ctx.restore();
  text(`${d.name} · ${d.role}`, W / 2, 372 + df.h + 12, 12, d.color, 'center', d.color);
  button('开始守卫', W / 2 - 80, 538, 160, 48, '#ffd45a', () => { newGame(); scene = 'game'; });
  if (best) text(`最好成绩：第 ${best} 波`, W / 2, 602, 11, '#8f98b8');
  text('立绘来自《龙心之火》', W / 2, 620, 10, '#5d6584');
}

// ---- Main loop -------------------------------------------------------------------------------
let loadP = 0, loadErr = null, last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  buttons = [];
  ctx.setTransform(RES, 0, 0, RES, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  if (scene === 'loading') {
    ctx.fillStyle = '#0b1020'; ctx.fillRect(0, 0, W, H);
    text('龙心守卫', W / 2, H / 2 - 40, 30, '#fff', 'center', '#ffb347', 800);
    text(loadErr ? '载入失败：' + loadErr : '正在描绘龙娘……', W / 2, H / 2 + 4, 13, '#cfd8ff');
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(80, H / 2 + 26, 200, 3);
    ctx.fillStyle = '#ffd45a'; ctx.fillRect(80, H / 2 + 26, 200 * loadP, 3);
  } else if (scene === 'title') {
    drawTitle(now);
  } else {
    update(dt);
    ctx.save();
    if (S.shake > 0) ctx.translate((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
    ctx.drawImage(drawBackground(), 0, 0, W, H);
    if (S.placing) {
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        if (pathCells.has(c + ',' + r) || towerAt(c, r) || (c === 4 && r === 12)) continue;
        star4(c * CELL + CELL / 2, FIELD_Y + r * CELL + CELL / 2, 2.2, S.placing.color, 0.35 + 0.25 * Math.sin(S.time * 4 + c + r));
      }
    }
    drawHeart(...cellCenter(4, 12));
    const things = [...S.towers.map((t) => ({ y: t.y, f: () => drawTower(t) })), ...S.enemies.map((e) => ({ y: e.y, f: () => drawEnemy(e) }))];
    things.sort((a, b) => a.y - b.y).forEach((o) => o.f());
    drawFx();
    ctx.restore();
    drawHud();
    drawPanel();
    if (S.hint && S.mode !== 'over' && S.mode !== 'win') {
      ctx.fillStyle = 'rgba(8,10,20,0.6)'; ctx.fillRect(0, PANEL_Y - 24, W, 22);
      text(S.hint, W / 2, PANEL_Y - 13, 11, '#e8ecff');
    }
    if (S.paused) text('已暂停', W / 2, FIELD_Y + FIELD_H / 2, 24, '#fff', 'center', '#8fd8ff', 800);
    if (S.cutin) drawCutin();
    if (S.mode === 'over' || S.mode === 'win') drawEnd();
  }
  requestAnimationFrame(frame);
}

resize();
requestAnimationFrame(frame);
loadArt((p) => (loadP = p)).then(() => { scene = "title"; window.__loaded = true; }).catch((e) => { loadErr = e.message; console.error(e); });

// debug hook for headless checks
window.__TD__ = { get S() { return S; }, start: () => { newGame(); scene = 'game'; }, startWave: () => startWave(), DRAGONS };
