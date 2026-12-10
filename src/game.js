import { loadPx, trim, crop, scaleTo } from './px.js';
import { DRAGONS, ENEMIES, MAX_WAVE, buildWave, gapOf, hpScale } from './data.js';

// ---- Layout (logical pixels, portrait 9:16) --------------------------------------------------
const W = 360, H = 640;
const HUD = 44, CELL = 40, COLS = 9, ROWS = 13;
const FIELD_Y = HUD, FIELD_H = ROWS * CELL; // 520
const PANEL_Y = FIELD_Y + FIELD_H;          // 564
const PANEL_H = H - PANEL_Y;                // 76
const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
const HEART = [4, 12];

// Routes, in cell coordinates. Ground enemies walk the winding road; fliers cut straight across.
const cellCenter = (c, r) => [c * CELL + CELL / 2, FIELD_Y + r * CELL + CELL / 2];
function makeRoute(cells) {
  const pts = cells.map(([c, r]) => cellCenter(c, r)), segs = [];
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0);
    segs.push({ x0, y0, x1, y1, len: l, start: len });
    len += l;
  }
  return { cells, pts, segs, len };
}
const GROUND = makeRoute([[1, -1.2], [1, 2], [7, 2], [7, 5], [1, 5], [1, 8], [7, 8], [7, 11], [4, 11], [4, 12]]);
const AIR = makeRoute([[7.5, -1.2], [5.5, 3], [2, 6.5], [3.2, 9.5], [4, 12]]);
function posAt(route, d) {
  if (d <= 0) return [route.segs[0].x0, route.segs[0].y0];
  for (const s of route.segs) {
    if (d <= s.start + s.len) { const t = (d - s.start) / s.len; return [s.x0 + (s.x1 - s.x0) * t, s.y0 + (s.y1 - s.y0) * t]; }
  }
  const s = route.segs[route.segs.length - 1];
  return [s.x1, s.y1];
}
const pathCells = new Set();
for (let i = 0; i < GROUND.cells.length - 1; i++) {
  let [c, r] = GROUND.cells[i].map(Math.round);
  const [c1, r1] = GROUND.cells[i + 1].map(Math.round);
  for (;;) {
    if (r >= 0) pathCells.add(c + ',' + r);
    if (c === c1 && r === r1) break;
    c += Math.sign(c1 - c); r += Math.sign(r1 - r);
  }
}

// ---- Canvas ----------------------------------------------------------------------------------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let RES = 2, fit = 1, offX = 0, offY = 0, bg = null;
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
const art = {}; // id -> { portrait, dragon, face } trimmed full-size canvases
const cache = new Map();
function scaled(id, key, src, lw, lh) {
  const k = `${id}|${key}|${lw}|${lh}|${RES}`;
  let c = cache.get(k);
  if (!c) { c = scaleTo(src, lw * RES, lh * RES); cache.set(k, c); }
  return c;
}
function dragonFig(d, lw) {
  const p = art[d.id].dragon, h = Math.round(lw * p.height / p.width);
  return { img: scaled(d.id, 'dragon', p, lw, h), w: lw, h };
}
function humanFig(d, lh) {
  const p = art[d.id].portrait, w = Math.round(lh * p.width / p.height);
  return { img: scaled(d.id, 'human', p, w, lh), w, h: lh };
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
  const get = (url) => loadPx(url).then((c) => { onProgress(++done / total); return trim(c); });
  await Promise.all(DRAGONS.map(async (d) => {
    const [p, g] = await Promise.all([get(`art/px/portrait_${d.id}.px`), get(`art/px/dragonart_${d.id}.px`)]);
    art[d.id] = { portrait: p, dragon: g };
  }));
}

// ---- Stats -----------------------------------------------------------------------------------
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage may be unavailable */ } },
};
let best = Number(store.get('dragontd.best') || 0);

const SCALED = { dmg: 0.4, dps: 0.4, range: 0.06 };
// t can be a placed tower or a preview { def, lv, branch }.
function stat(t, k) {
  const d = t.def;
  if (t.branch) {
    const v = d.branches[t.branch][k];
    if (v !== undefined) return v;
  }
  const base = d[k];
  if (base === undefined || !(k in SCALED)) return base;
  return base * (1 + SCALED[k] * ((t.branch ? 3 : t.lv) - 1));
}
const upCost = (t) => Math.round(t.def.cost * (0.6 + 0.3 * t.lv));
const branchCost = (t) => Math.round(t.def.cost * 1.8);
const sellValue = (t) => Math.round(t.spent * 0.6);
const TARGETS = [['first', '最前'], ['strong', '最强'], ['close', '最近'], ['last', '最后']];
const rangeWord = (r) => (r < 85 ? '近' : r < 125 ? '中' : '远');
const rateWord = (s) => (s < 0.6 ? '快' : s < 1.3 ? '中' : '慢');

function effectsOf(t) {
  const out = [], s = (k) => stat(t, k);
  if (s('splash')) out.push(`范围爆炸（半径 ${Math.round(s('splash'))}）`);
  if (s('chain') > 1) out.push(`连锁 ${s('chain')} 个`);
  if (s('pierce') > 1) out.push(`贯穿 ${s('pierce')} 个`);
  if (s('slow')) out.push(`减速 ${Math.round(s('slow') * 100)}%，${s('slowTime')} 秒`);
  if (s('burn')) out.push(`灼烧 每秒 ${s('burn')}，${s('burnTime')} 秒`);
  if (s('armorPierce')) out.push(s('armorPierce') >= 1 ? '无视护甲' : `无视 ${Math.round(s('armorPierce') * 100)}% 护甲`);
  if (s('vuln')) out.push(`易伤：受到伤害 +${Math.round(s('vuln') * 100)}%`);
  if (s('stun')) out.push(`眩晕 ${s('stun')} 秒`);
  return out.length ? out.join('；') : '无';
}

// ---- State -----------------------------------------------------------------------------------
let S;
function newGame() {
  S = {
    mode: 'play', gold: 280, lives: 20, wave: 0, cleared: 0,
    spawnQ: [], spawnT: 0, enemies: [], towers: [], fx: [], projs: [], texts: [],
    pick: null, ghost: null, drag: null, selected: null, sheet: null, branchPick: null,
    speed: 1, paused: false, cutin: null, time: 0, shake: 0,
    hint: '点头像看属性，再点路边空地；也可以把头像直接拖到空地上',
  };
}

const towerAt = (c, r) => S.towers.find((t) => t.c === c && t.r === r);
const canBuild = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS && !pathCells.has(c + ',' + r)
  && !(c === HEART[0] && r === HEART[1]) && !towerAt(c, r);
const waveIdle = () => !S.spawnQ.length;
const canStartWave = () => waveIdle() && (S.mode === 'endless' || (S.mode === 'play' && S.wave < MAX_WAVE));

function startWave() {
  if (!canStartWave()) return;
  if (S.enemies.length && S.wave > 0) { // calling early, like Kingdom Rush
    const bonus = 10 + S.wave;
    S.gold += bonus;
    S.texts.push({ x: 320, y: HUD + 14, s: `提前开战 +${bonus}`, t: 0, color: '#ffd45a' });
  }
  S.wave++;
  S.hint = '';
  const q = [];
  for (const [type, count] of buildWave(S.wave)) for (let i = 0; i < count; i++) q.push(type);
  q.sort((a, b) => (a === 'boss') - (b === 'boss'));
  S.spawnQ = q; S.spawnT = 0.3;
}

function spawn(type) {
  const e = ENEMIES[type], m = hpScale(S.wave), route = e.fly ? AIR : GROUND;
  const [x, y] = posAt(route, 0);
  S.enemies.push({
    type, def: e, route, hp: e.hp * m, max: e.hp * m, d: -10, x, y,
    slowF: 0, slowT: 0, burn: 0, burnT: 0, vuln: 0, vulnT: 0, stunT: 0, hit: 0, wob: Math.random() * 6,
  });
}

function damage(e, amt, dtype, armorPierce = 0) {
  if (e.hp <= 0) return;
  const block = dtype === 'phys' ? (e.def.armor || 0) * (1 - Math.min(1, armorPierce)) : (e.def.mr || 0);
  e.hp -= amt * (1 - block) * (1 + (e.vulnT > 0 ? e.vuln : 0));
  if (amt > 2) e.hit = 0.1;
  if (e.hp <= 0) {
    S.gold += e.def.gold;
    S.texts.push({ x: e.x, y: e.y - 10, s: '+' + e.def.gold, t: 0, color: '#ffd45a' });
    burst(e.x, e.y, e.def.color, 10);
  }
}
function slowE(e, f, time) { if (f >= e.slowF || e.slowT <= 0) { e.slowF = f; e.slowT = time; } }
function vulnE(e, v, time) { e.vuln = Math.max(e.vulnT > 0 ? e.vuln : 0, v); e.vulnT = Math.max(e.vulnT, time); }

function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 70;
    S.fx.push({ k: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: 0.35 + Math.random() * 0.3, color });
  }
}

const reach = (t, e) => e.hp > 0 && e.d > 0 && (!e.def.fly || t.def.air);
function targets(t) {
  const r = stat(t, 'range');
  return S.enemies.filter((e) => reach(t, e) && Math.hypot(e.x - t.x, e.y - t.y) <= r);
}
function choose(t, list) {
  if (!list.length) return null;
  const key = {
    first: (e) => e.d / e.route.len, last: (e) => -e.d / e.route.len, strong: (e) => e.hp,
    close: (e) => -Math.hypot(e.x - t.x, e.y - t.y),
  }[t.target];
  return list.reduce((a, b) => (key(b) > key(a) ? b : a));
}
// Enemies on the line from the tower through the target, nearest first.
function lineHits(t, tgt, n, width) {
  if (n <= 1) return { hits: [tgt], end: [tgt.x, tgt.y] };
  const dx = tgt.x - t.x, dy = tgt.y - t.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  const r = stat(t, 'range') + 20;
  const on = S.enemies.filter((e) => reach(t, e)).map((e) => {
    const px = e.x - t.x, py = e.y - t.y;
    return { e, along: px * ux + py * uy, off: Math.abs(px * uy - py * ux) };
  }).filter((o) => o.along > 0 && o.along <= r && o.off <= width + o.e.def.r * 0.5);
  on.sort((a, b) => a.along - b.along);
  let hits = on.slice(0, n).map((o) => o.e);
  if (!hits.includes(tgt)) hits = [tgt, ...hits].slice(0, n);
  const far = Math.min(r, Math.max(L, ...hits.map((e) => (e.x - t.x) * ux + (e.y - t.y) * uy)));
  return { hits, end: [t.x + ux * far, t.y + uy * far] };
}

function fire(t) {
  const d = t.def, list = targets(t), dmg = stat(t, 'dmg');
  if (d.kind === 'shadow') {
    if (!list.length) return false;
    const tick = stat(t, 'dps') * stat(t, 'rate'), v = stat(t, 'vuln'), sl = stat(t, 'slow');
    for (const e of list) {
      damage(e, tick, d.dtype);
      if (v) vulnE(e, v, 0.7);
      if (sl) slowE(e, sl, stat(t, 'slowTime'));
    }
    S.fx.push({ k: 'ring', x: t.x, y: t.y, r: stat(t, 'range'), t: 0, life: 0.5, color: d.color });
    return true;
  }
  const tgt = choose(t, list);
  if (!tgt) return false;
  t.face = tgt.x < t.x ? -1 : 1;
  if (d.kind === 'spear' || d.kind === 'gun') {
    const { hits, end } = lineHits(t, tgt, stat(t, 'pierce') || 1, d.kind === 'gun' ? 8 : 12);
    for (const e of hits) { damage(e, dmg, d.dtype, stat(t, 'armorPierce') || 0); if (d.kind === 'gun') burst(e.x, e.y, d.color, 5); }
    S.fx.push({ k: 'line', x0: t.x, y0: t.y - 12, x1: end[0], y1: end[1], t: 0, life: d.kind === 'gun' ? 0.22 : 0.14, color: d.color, w: t.branch ? 4.5 : 2.5 });
  } else if (d.kind === 'thunder') {
    let cur = tgt, px = t.x, py = t.y - 22;
    const hit = new Set([cur]), n = stat(t, 'chain'), stun = stat(t, 'stun');
    for (let i = 0; i < n && cur; i++) {
      damage(cur, dmg * Math.pow(0.85, i), d.dtype);
      if (stun) cur.stunT = Math.max(cur.stunT, stun);
      S.fx.push({ k: 'bolt', pts: zigzag(px, py, cur.x, cur.y), t: 0, life: 0.18, color: d.color, w: stun ? 4 : 2.5 });
      px = cur.x; py = cur.y;
      const next = S.enemies.filter((e) => reach(t, e) && !hit.has(e) && Math.hypot(e.x - px, e.y - py) < 72);
      cur = next.sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py))[0];
      if (cur) hit.add(cur);
    }
  } else { // fire, ice: a travelling projectile that splashes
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
    if (!reach(t, e) || Math.hypot(e.x - p.tx, e.y - p.ty) > splash + e.def.r * 0.5) continue;
    damage(e, p.dmg, d.dtype);
    if (stat(t, 'slow')) slowE(e, stat(t, 'slow'), stat(t, 'slowTime'));
    if (stat(t, 'vuln')) vulnE(e, stat(t, 'vuln'), stat(t, 'slowTime'));
    if (stat(t, 'burn')) { e.burn = Math.max(e.burnT > 0 ? e.burn : 0, stat(t, 'burn')); e.burnT = stat(t, 'burnTime'); }
  }
  S.fx.push({ k: 'ring', x: p.tx, y: p.ty, r: splash, t: 0, life: 0.3, color: d.color, fill: true });
  burst(p.tx, p.ty, d.color, 8);
}

// ---- Actions ---------------------------------------------------------------------------------
function place(d, c, r) {
  if (!canBuild(c, r)) { S.hint = '这里不能放'; return false; }
  if (S.gold < d.cost) { S.hint = '金币不够'; return false; }
  S.gold -= d.cost;
  const [x, y] = cellCenter(c, r);
  const t = { def: d, c, r, x, y, lv: 1, branch: null, spent: d.cost, cd: 0, face: d.faces === 'R' ? 1 : -1, recoil: 0, born: S.time, target: 'first' };
  S.towers.push(t);
  S.fx.push({ k: 'summon', def: d, x, y: y + CELL / 2 - 4, t: 0, life: 0.6 });
  S.fx.push({ k: 'ring', x, y, r: stat(t, 'range'), t: 0, life: 0.6, color: d.color });
  burst(x, y, d.color, 14);
  S.ghost = null; S.drag = null;
  S.hint = S.wave === 0 ? '放好了就点右上角「开战」' : '';
  if (S.gold < d.cost) { S.pick = null; S.sheet = null; }
  return true;
}
function upgrade(t) {
  const c = upCost(t);
  if (S.gold < c || t.lv >= 3 || t.branch) return;
  S.gold -= c; t.spent += c; t.lv++;
  S.fx.push({ k: 'ring', x: t.x, y: t.y, r: 26, t: 0, life: 0.4, color: t.def.color });
}
function awaken(t, b) {
  const c = branchCost(t);
  if (S.gold < c || t.lv < 3 || t.branch) return;
  S.gold -= c; t.spent += c; t.branch = b; t.cd = 0;
  S.branchPick = null;
  S.cutin = { def: t.def, branch: t.def.branches[b], t: 0 };
  burst(t.x, t.y, t.def.color, 30);
  S.fx.push({ k: 'ring', x: t.x, y: t.y, r: 60, t: 0, life: 0.8, color: '#ffe9a8' });
}
function sell(t) {
  S.gold += sellValue(t);
  S.towers = S.towers.filter((x) => x !== t);
  S.selected = null; S.sheet = null;
}
function selectTower(t) {
  S.selected = t; S.sheet = { def: t.def, tower: t }; S.pick = null; S.ghost = null;
}
function pickCard(d) {
  if (S.pick === d) { S.pick = null; S.sheet = null; S.ghost = null; return; }
  S.pick = d; S.sheet = { def: d }; S.selected = null; S.ghost = null;
  S.hint = '点路边空地预览范围，再点一次放下';
}

// ---- Update ----------------------------------------------------------------------------------
function update(dt) {
  S.time += dt;
  if (S.cutin) { S.cutin.t += dt; if (S.cutin.t > 1.9) S.cutin = null; dt *= 0.12; }
  if (S.mode !== 'play' && S.mode !== 'endless') return;
  if (S.paused || S.branchPick) return;
  dt *= S.speed;

  if (S.spawnQ.length) {
    S.spawnT -= dt;
    if (S.spawnT <= 0) { const type = S.spawnQ.shift(); spawn(type); S.spawnT = S.spawnQ.length ? gapOf(S.spawnQ[0]) : 0; }
  }

  for (const e of S.enemies) {
    if (e.hp <= 0) continue;
    if (e.slowT > 0) e.slowT -= dt; else e.slowF = 0;
    if (e.vulnT > 0) e.vulnT -= dt;
    if (e.burnT > 0) { e.burnT -= dt; damage(e, e.burn * dt, 'magic'); }
    if (e.hit > 0) e.hit -= dt;
    if (e.stunT > 0) { e.stunT -= dt; continue; }
    e.d += e.def.speed * (1 - e.slowF) * dt;
    [e.x, e.y] = posAt(e.route, e.d);
    if (e.d >= e.route.len && e.hp > 0) {
      e.hp = 0;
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
  if (S.cleared < S.wave && !S.spawnQ.length && !S.enemies.length) {
    S.cleared = S.wave;
    const bonus = 25 + 4 * S.wave;
    S.gold += bonus;
    S.texts.push({ x: W / 2, y: FIELD_Y + FIELD_H / 2, s: `第 ${S.wave} 波守住了  +${bonus}`, t: 0, color: '#ffe9a8', big: true });
    if (S.wave > best) { best = S.wave; store.set('dragontd.best', String(best)); }
    if (S.wave >= MAX_WAVE && S.mode === 'play') end(true);
  }
}

function end(win) {
  S.mode = win ? 'win' : 'over';
  S.pick = S.ghost = S.drag = S.selected = S.sheet = S.branchPick = null;
  if (S.wave > best) { best = S.wave; store.set('dragontd.best', String(best)); }
}

// ---- Input -----------------------------------------------------------------------------------
let scene = 'loading'; // loading | title | game
let buttons = [];
function addBtn(x, y, w, h, fn, drag = null) { buttons.push({ x, y, w, h, fn, drag }); }
const toLogical = (ev) => [(ev.clientX - offX) / fit, (ev.clientY - offY) / fit];
// The ghost sits a little above the finger while dragging, so the finger doesn't hide it.
const dragCell = (x, y) => [Math.floor(x / CELL), Math.floor((y - 34 - FIELD_Y) / CELL)];

canvas.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  const [x, y] = toLogical(ev);
  const b = [...buttons].reverse().find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
  if (b && b.drag && S && S.mode !== 'over' && S.mode !== 'win') {
    S.drag = { def: b.drag, x, y, moved: false, fn: b.fn };
    try { canvas.setPointerCapture(ev.pointerId); } catch { /* not all browsers */ }
    return;
  }
  if (b) { b.fn(); return; }
  if (scene === 'game') tapField(x, y);
});
canvas.addEventListener('pointermove', (ev) => {
  if (!S || !S.drag) return;
  const [x, y] = toLogical(ev);
  S.drag.x = x; S.drag.y = y;
  if (y < PANEL_Y - 6) { S.drag.moved = true; S.sheet = null; S.selected = null; }
});
const pointerEnd = (ev) => {
  if (!S || !S.drag) return;
  const dg = S.drag;
  S.drag = null;
  if (!dg.moved) { dg.fn(); return; }
  const [x, y] = toLogical(ev);
  const [c, r] = dragCell(x, y);
  if (y < PANEL_Y - 6) place(dg.def, c, r);
};
canvas.addEventListener('pointerup', pointerEnd);
canvas.addEventListener('pointercancel', () => { if (S) S.drag = null; });

function tapField(x, y) {
  if (S.mode !== 'play' && S.mode !== 'endless') return;
  if (y < FIELD_Y || y >= PANEL_Y) return;
  const c = Math.floor(x / CELL), r = Math.floor((y - FIELD_Y) / CELL);
  const t = towerAt(c, r);
  if (t) { if (S.selected === t) { S.selected = null; S.sheet = null; } else selectTower(t); return; }
  if (S.pick) {
    if (!canBuild(c, r)) { S.hint = '这里是路，放在路边的空地上'; return; }
    if (S.ghost && S.ghost.c === c && S.ghost.r === r) { place(S.pick, c, r); return; }
    S.ghost = { c, r }; S.sheet = null;
    S.hint = S.gold >= S.pick.cost ? '再点一次这里，或点「放下」' : '金币不够';
    return;
  }
  S.selected = null; S.sheet = null;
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
  ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = r * 2;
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
// Wraps Chinese text by characters; returns the number of lines drawn.
function wrapText(s, x, y, maxW, size, color, lineH) {
  ctx.save(); ctx.font = `500 ${size}px ${FONT}`;
  const lines = [];
  let cur = '';
  for (const ch of s) {
    if (ctx.measureText(cur + ch).width > maxW && cur) { lines.push(cur); cur = ch; } else cur += ch;
  }
  if (cur) lines.push(cur);
  ctx.restore();
  lines.forEach((l, i) => text(l, x, y + i * lineH, size, color, 'left', null, 500));
  return lines.length;
}
function button(label, x, y, w, h, color, fn, enabled = true, sub = null) {
  ctx.save();
  const g = ctx.createRadialGradient(x + w / 2, y + h / 2, 2, x + w / 2, y + h / 2, w * 0.7);
  g.addColorStop(0, enabled ? hexA(color, 0.24) : 'rgba(255,255,255,0.04)'); g.addColorStop(1, 'rgba(0,0,0,0)');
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
function panelBg(x, y, w, h, color) {
  ctx.save();
  ctx.fillStyle = 'rgba(6,8,18,0.9)'; ctx.fillRect(x, y, w, h);
  ctx.restore();
  glowLine(x, y, x + w, y, color); glowLine(x, y + h, x + w, y + h, color);
  star4(x + 6, y, 3.5, color); star4(x + w - 6, y + h, 3.5, color);
}
function rangeRing(x, y, r, color, ok = true) {
  ctx.save();
  ctx.fillStyle = hexA(ok ? color : '#ff5a6e', 0.1);
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = hexA(ok ? color : '#ff5a6e', 0.85); ctx.shadowColor = ok ? color : '#ff5a6e'; ctx.shadowBlur = 8;
  ctx.setLineDash([5, 5]); ctx.lineDashOffset = -S.time * 12; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

// Static field, drawn once per resolution.
function drawBackground() {
  if (bg) return bg;
  bg = document.createElement('canvas');
  bg.width = W * RES; bg.height = H * RES;
  const b = bg.getContext('2d');
  b.scale(RES, RES);
  const g = b.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b1020'); g.addColorStop(0.5, '#0f1a24'); g.addColorStop(1, '#0a0e18');
  b.fillStyle = g; b.fillRect(0, 0, W, H);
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
  b.lineCap = 'round'; b.lineJoin = 'round';
  const road = () => { b.beginPath(); GROUND.pts.forEach(([x, y], i) => (i ? b.lineTo(x, y) : b.moveTo(x, y))); };
  b.strokeStyle = '#1c2230'; b.lineWidth = CELL - 4; road(); b.stroke();
  b.strokeStyle = '#262d3e'; b.lineWidth = CELL - 12; b.stroke();
  for (let i = 0; i < 260; i++) {
    const [x, y] = posAt(GROUND, rnd() * GROUND.len);
    b.fillStyle = `rgba(170,180,210,${0.04 + rnd() * 0.06})`;
    b.fillRect(x + (rnd() - 0.5) * 26, y + (rnd() - 0.5) * 26, 2 + rnd() * 3, 1.5);
  }
  b.save(); b.strokeStyle = 'rgba(122,92,255,0.18)'; b.lineWidth = 1; b.setLineDash([2, 8]);
  b.shadowColor = '#7a5cff'; b.shadowBlur = 6; road(); b.stroke(); b.restore();
  // the fliers' route, faint, so players can plan anti-air
  b.save(); b.strokeStyle = 'rgba(255,122,184,0.16)'; b.lineWidth = 1.2; b.setLineDash([1, 7]);
  b.beginPath(); AIR.pts.forEach(([x, y], i) => (i ? b.lineTo(x, y) : b.moveTo(x, y))); b.stroke(); b.restore();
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

// Enemy body at the origin of the current transform; r is the radius.
function enemyBody(type, def, r, time, flash) {
  ctx.fillStyle = flash ? '#fff' : def.color;
  ctx.shadowColor = def.color; ctx.shadowBlur = type === 'boss' ? 18 : 8;
  ctx.beginPath();
  if (type === 'brute') {
    ctx.moveTo(-r, r * 0.6); ctx.lineTo(-r * 0.8, -r * 0.7); ctx.lineTo(0, -r); ctx.lineTo(r * 0.8, -r * 0.7); ctx.lineTo(r, r * 0.6); ctx.closePath();
  } else if (type === 'runner') {
    ctx.moveTo(0, -r * 1.2); ctx.lineTo(r, r * 0.8); ctx.lineTo(-r, r * 0.8); ctx.closePath();
  } else if (type === 'boss') {
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + time; const rr = i % 2 ? r * 0.75 : r * 1.1; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath();
  } else if (type === 'ghost') {
    ctx.globalAlpha *= 0.75;
    ctx.arc(0, -r * 0.2, r, Math.PI, 0);
    for (let i = 0; i <= 4; i++) ctx.lineTo(r - i * r / 2, r * 0.9 + (i % 2 ? -r * 0.35 : 0) + Math.sin(time * 6 + i) * 1.5);
    ctx.closePath();
  } else if (type === 'bat') {
    const flap = Math.sin(time * 14) * r * 0.5;
    ctx.moveTo(0, -r * 0.6); ctx.lineTo(r * 1.6, -r * 0.4 - flap); ctx.lineTo(r * 0.9, r * 0.2); ctx.lineTo(r * 0.4, r * 0.1);
    ctx.lineTo(0, r * 0.7); ctx.lineTo(-r * 0.4, r * 0.1); ctx.lineTo(-r * 0.9, r * 0.2); ctx.lineTo(-r * 1.6, -r * 0.4 - flap); ctx.closePath();
  } else ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff3b0';
  const ey = -r * 0.15, ex = r * 0.35, er = Math.max(1.2, r * 0.16);
  ctx.beginPath(); ctx.arc(-ex, ey, er, 0, Math.PI * 2); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
}

function drawEnemy(e) {
  const d = e.def, fly = d.fly, bob = Math.sin(S.time * (fly ? 5 : 8) + e.wob) * (fly ? 3 : 1.5);
  const lift = fly ? 14 : 0;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(e.x, e.y + d.r * 0.8, d.r * (fly ? 0.8 : 1), d.r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.translate(e.x, e.y + bob - lift);
  enemyBody(e.type, d, d.r, S.time + e.wob, e.hit > 0);
  if (e.slowT > 0) { ctx.strokeStyle = 'rgba(160,230,255,0.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, d.r + 3, 0, Math.PI * 2); ctx.stroke(); }
  if (e.burnT > 0) star4((Math.random() - 0.5) * d.r, -d.r - 2, 3, '#ff8a3d');
  if (e.vulnT > 0) { ctx.strokeStyle = 'rgba(183,124,255,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, d.r + 5, 0, Math.PI * 2); ctx.stroke(); }
  if (e.stunT > 0) for (let i = 0; i < 3; i++) star4(Math.cos(S.time * 6 + i * 2.1) * d.r, -d.r - 4 + Math.sin(S.time * 6 + i * 2.1) * 3, 2.2, '#fff8b0');
  ctx.restore();
  if (e.hp < e.max) {
    const w = d.r * 2 + 4, x = e.x - w / 2, y = e.y - d.r - 8 - lift;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x, y, w, 3);
    ctx.fillStyle = e.hp / e.max > 0.5 ? '#7dff9a' : e.hp / e.max > 0.25 ? '#ffd45a' : '#ff5a6e';
    ctx.fillRect(x, y, w * Math.max(0, e.hp / e.max), 3);
  }
}

function figWidth(t) { return t.branch ? 88 : [0, 58, 66, 74][t.lv]; }
function drawDragon(d, x, groundY, width, face, alpha = 1, glow = 0) {
  const f = dragonFig(d, width);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, groundY);
  ctx.scale((d.faces === 'R' ? 1 : -1) * face, 1);
  if (glow) { ctx.shadowColor = d.color; ctx.shadowBlur = glow; }
  ctx.drawImage(f.img, -f.w / 2, -f.h, f.w, f.h);
  ctx.restore();
}

function drawTower(t) {
  const d = t.def, sel = S.selected === t, groundY = t.y + CELL / 2 - 4;
  ctx.save();
  const g = ctx.createRadialGradient(t.x, groundY, 1, t.x, groundY, 22);
  g.addColorStop(0, hexA(d.color, sel ? 0.6 : 0.35)); g.addColorStop(1, hexA(d.color, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(t.x, groundY, 22, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  const pop = Math.min(1, (S.time - t.born) / 0.35);
  const hover = Math.sin(S.time * 2.4 + t.c + t.r) * 2 - (t.recoil > 0 ? 2 : 0);
  ctx.save(); ctx.translate(t.x, groundY); ctx.scale(pop, pop); ctx.translate(-t.x, -groundY);
  drawDragon(d, t.x, groundY - 4 + hover, figWidth(t), t.face, 1, t.branch ? 14 : 4);
  ctx.restore();
  const n = t.branch ? 4 : t.lv;
  for (let i = 0; i < n; i++) star4(t.x - (n - 1) * 4 + i * 8, groundY + 5, t.branch ? 3 : 2.4, t.branch ? '#ffe9a8' : d.color);
}

function drawGhost(d, c, r, ok) {
  const [x, y] = cellCenter(c, r);
  rangeRing(x, y, stat({ def: d, lv: 1 }, 'range'), d.color, ok);
  ctx.save(); ctx.strokeStyle = hexA(ok ? d.color : '#ff5a6e', 0.9); ctx.lineWidth = 1.5;
  ctx.strokeRect(c * CELL + 3, FIELD_Y + r * CELL + 3, CELL - 6, CELL - 6); ctx.restore();
  drawDragon(d, x, y + CELL / 2 - 8, 58, d.faces === 'R' ? 1 : -1, 0.6);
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
      ctx.strokeStyle = f.color; ctx.lineWidth = f.w; ctx.shadowColor = f.color; ctx.shadowBlur = 12; ctx.lineJoin = 'round';
      ctx.beginPath(); f.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
    } else if (f.k === 'summon') { // the human form fades as the dragon takes her place
      const h = humanFig(f.def, 64);
      ctx.globalAlpha = a; ctx.shadowColor = f.def.color; ctx.shadowBlur = 12;
      ctx.drawImage(h.img, f.x - h.w / 2, f.y - h.h - f.t * 30, h.w, h.h);
    }
    ctx.restore();
  }
  for (const p of S.projs) {
    const c = p.tower.def.color;
    ctx.save(); ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.tower.branch ? 6 : 4, 0, Math.PI * 2); ctx.fill();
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
  star4(64, 22, 5, '#ffd45a'); text(String(S.gold), 74, 22, 15, '#fff', 'left', '#ffd45a', 700);
  text(S.mode === 'endless' ? `第 ${S.wave} 波` : `第 ${S.wave}/${MAX_WAVE} 波`, 158, 22, 12, '#cfd8ff', 'center');
  button(S.paused ? '继续' : '暂停', 198, 6, 42, 32, '#8fd8ff', () => (S.paused = !S.paused));
  button(S.speed === 1 ? '1×' : '2×', 242, 6, 32, 32, '#8fd8ff', () => (S.speed = S.speed === 1 ? 2 : 1));
  const can = canStartWave(), early = can && S.enemies.length && S.wave > 0;
  if (can) star4(352, 10, 3, '#ffd45a', 0.6 + 0.4 * Math.sin(S.time * 5));
  button(!waveIdle() ? '出怪中' : early ? '提前开战' : '开战', 278, 6, 78, 32, '#ffd45a', startWave, can);
}

// Next wave preview: which enemies, how many, and what makes them dangerous.
function drawWavePreview(y) {
  const w = S.wave + 1;
  if (S.mode === 'play' && w > MAX_WAVE) return false;
  const groups = buildWave(w);
  ctx.fillStyle = 'rgba(8,10,20,0.7)'; ctx.fillRect(0, y, W, 22);
  text(`第 ${w} 波`, 6, y + 11, 10, '#8f98b8', 'left');
  let x = 48;
  for (const [type, n] of groups) {
    const e = ENEMIES[type];
    ctx.save(); ctx.translate(x + 6, y + 12); enemyBody(type, e, 5.5, S.time, false); ctx.restore();
    const label = `${e.name}×${n}${e.trait !== '普通' ? ' ' + e.trait : ''}`;
    const hot = e.fly || e.armor >= 0.5 || e.mr >= 0.5 || type === 'boss' || e.speed > 60;
    text(label, x + 14, y + 11, 10, hot ? '#ffd0a8' : '#cfd8ff', 'left');
    ctx.save(); ctx.font = `600 10px ${FONT}`; x += 22 + ctx.measureText(label).width; ctx.restore();
  }
  return true;
}

function drawPanel() {
  ctx.fillStyle = 'rgba(8,10,20,0.88)'; ctx.fillRect(0, PANEL_Y, W, PANEL_H);
  glowLine(0, PANEL_Y + 0.5, W, PANEL_Y + 0.5, '#7a5cff', 0.7);
  if (S.selected) return drawTowerActions(S.selected);
  const cw = W / DRAGONS.length;
  DRAGONS.forEach((d, i) => {
    const x = i * cw, y = PANEL_Y, ok = S.gold >= d.cost, on = S.pick === d || (S.drag && S.drag.def === d);
    if (on) {
      const g = ctx.createRadialGradient(x + cw / 2, y + 28, 2, x + cw / 2, y + 28, 40);
      g.addColorStop(0, hexA(d.color, 0.45)); g.addColorStop(1, hexA(d.color, 0));
      ctx.fillStyle = g; ctx.fillRect(x, y, cw, PANEL_H);
    }
    const s = 44, cx = x + cw / 2, cy = y + 27;
    ctx.save(); ctx.globalAlpha = ok ? 1 : 0.4;
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, s / 2, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(face(d, s), cx - s / 2, y + 5, s, s); ctx.restore();
    ctx.strokeStyle = hexA(d.color, on ? 1 : 0.6); ctx.lineWidth = on ? 2 : 1; ctx.shadowColor = d.color; ctx.shadowBlur = on ? 10 : 4;
    ctx.beginPath(); ctx.arc(cx, cy, s / 2, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    if (d.air) star4(cx + 17, y + 9, 3, '#ff7ab8', ok ? 1 : 0.4); // can hit fliers
    text(d.name, cx, y + 57, 11, ok ? '#fff' : '#777', 'center', on ? d.color : null);
    text(String(d.cost), cx, y + 69, 10, ok ? '#ffd45a' : '#776a44');
    addBtn(x, y, cw, PANEL_H, () => pickCard(d), d);
  });
}

function drawTowerActions(t) {
  const d = t.def, y = PANEL_Y;
  ctx.save(); ctx.beginPath(); ctx.arc(30, y + 38, 24, 0, Math.PI * 2); ctx.clip();
  ctx.drawImage(face(d, 48), 6, y + 14, 48, 48); ctx.restore();
  ctx.save(); ctx.strokeStyle = d.color; ctx.shadowColor = d.color; ctx.shadowBlur = 8; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(30, y + 38, 24, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  text(`${d.name} · ${t.branch ? d.branches[t.branch].name : 'Lv.' + t.lv}`, 62, y + 13, 12, '#fff', 'left', d.color, 700);
  const bw = 72, by = y + 32;
  if (!t.branch && t.lv < 3) {
    const c = upCost(t);
    button('升级', 60, by, bw, 38, d.color, () => upgrade(t), S.gold >= c, String(c));
  } else if (!t.branch) {
    button('觉醒', 60, by, bw, 38, '#ffd45a', () => { S.branchPick = t; }, true, String(branchCost(t)));
  } else text('已觉醒', 60 + bw / 2, by + 19, 12, '#ffe9a8', 'center', '#ffb347');
  const ti = TARGETS.findIndex(([k]) => k === t.target);
  if (t.def.kind !== 'shadow') button('目标', 136, by, bw, 38, '#8fd8ff', () => { t.target = TARGETS[(ti + 1) % TARGETS.length][0]; }, true, TARGETS[ti][1]);
  else text('光环', 136 + bw / 2, by + 19, 12, '#b9c2e0');
  button('出售', 212, by, bw, 38, '#ff8a9a', () => sell(t), true, '+' + sellValue(t));
  button('关闭', 288, by, bw - 4, 38, '#8fd8ff', () => { S.selected = null; S.sheet = null; });
}

// Stat sheet for a dragon card or a placed dragon: human-form portrait on the left, numbers on the right.
const SHEET_H = 206;
function sheetY() {
  const t = S.sheet.tower;
  return t && t.r <= 6 ? PANEL_Y - 30 - SHEET_H : FIELD_Y + 6;
}
function drawSheet() {
  const { def: d, tower } = S.sheet, t = tower || { def: d, lv: 1 };
  const x = 6, y = sheetY(), w = W - 12;
  panelBg(x, y, w, SHEET_H, d.color);
  const h = humanFig(d, SHEET_H - 12);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y + 1, 104, SHEET_H - 2); ctx.clip();
  ctx.drawImage(h.img, x + 52 - h.w / 2, y + 6, h.w, h.h); ctx.restore();
  const tx = x + 112, maxW = w - 118;
  const title = tower ? `${d.name} · ${tower.branch ? d.branches[tower.branch].name : 'Lv.' + tower.lv}` : `${d.name} · ${d.cost} 金`;
  text(title, tx, y + 14, 14, '#fff', 'left', d.color, 700);
  text(d.epithet, tx, y + 31, 10, d.color, 'left');
  const rate = stat(t, 'rate'), dmg = stat(t, 'dmg'), dps = stat(t, 'dps');
  const rows = [
    ['攻击', tower && tower.branch ? d.branches[tower.branch].desc : d.attack],
    ['伤害', `${d.dtype === 'phys' ? '物理' : '法术'} · ${dps ? `每秒 ${Math.round(dps)}` : `每次 ${Math.round(dmg)}`}`],
    ['范围', `${Math.round(stat(t, 'range'))}（${rangeWord(stat(t, 'range'))}）`],
    ['攻速', `${rateWord(rate)} · 每秒 ${(1 / rate).toFixed(1)} 次`],
    ['对空', d.air ? '能打飞行' : '打不到飞行'],
    ['特效', effectsOf(t)],
    ['克制', d.dtype === 'phys' ? '克高魔抗，怕重甲' : '克重甲，怕高魔抗'],
  ];
  if (!tower || !tower.branch) rows.push(['觉醒', `${d.branches.A.name} / ${d.branches.B.name}`]);
  let ry = y + 50;
  for (const [k, v] of rows) {
    text(k, tx, ry, 10, '#8f98b8', 'left', null, 500);
    const n = wrapText(v, tx + 30, ry, maxW - 30, 10.5, k === '对空' && !d.air ? '#ffb0b0' : '#e8ecff', 13);
    ry += 6 + n * 13;
  }
  addBtn(x, y, w, SHEET_H, () => { S.sheet = null; if (!tower) S.hint = '点路边空地预览范围，再点一次放下'; });
}

function drawBranchPick(t) {
  const d = t.def, c = branchCost(t);
  ctx.fillStyle = 'rgba(4,4,12,0.82)'; ctx.fillRect(0, 0, W, H);
  addBtn(0, 0, W, H, () => {}); // swallow taps behind the dialog
  text(`${d.name} · 觉醒`, W / 2, 88, 22, '#fff', 'center', d.color, 800);
  text(`选一条路，花费 ${c} 金，选了就不能改`, W / 2, 114, 12, '#cfd8ff');
  ['A', 'B'].forEach((b, i) => {
    const br = d.branches[b], y = 140 + i * 200, pv = { def: d, lv: 3, branch: b };
    panelBg(14, y, W - 28, 184, d.color);
    drawDragon(d, 92, y + 120, 140, d.faces === 'R' ? 1 : -1, 1, 10);
    text(br.name, 176, y + 24, 16, '#fff', 'left', d.color, 800);
    wrapText(br.desc, 176, y + 48, 160, 11, '#e8ecff', 15);
    const line = `${pv.def.kind === 'shadow' ? '每秒 ' + stat(pv, 'dps') : '伤害 ' + stat(pv, 'dmg')} · 范围 ${stat(pv, 'range')} · 每秒 ${(1 / stat(pv, 'rate')).toFixed(1)} 次`;
    wrapText(line, 176, y + 92, 160, 10, '#b9c2e0', 13);
    button('选这个', 196, y + 130, 120, 40, d.color, () => awaken(t, b), S.gold >= c, String(c));
  });
  button('取消', W / 2 - 60, 548, 120, 40, '#8fd8ff', () => { S.branchPick = null; });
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
  const hf = humanFig(d, 230);
  ctx.save(); ctx.globalAlpha = a * Math.max(0, 1 - t / 0.9);
  ctx.drawImage(hf.img, 10 - t * 30, cy - hf.h / 2 - 10, hf.w, hf.h); ctx.restore();
  const ease = 1 - Math.pow(1 - Math.min(1, t / 0.7), 3);
  const df = dragonFig(d, 330);
  ctx.save(); ctx.shadowColor = d.color; ctx.shadowBlur = 24;
  ctx.drawImage(df.img, W - ease * (W - 15) - (t > 0.7 ? (t - 0.7) * 12 : 0), cy - df.h / 2, df.w, df.h); ctx.restore();
  for (let i = 0; i < 8; i++) star4((i * 53 + t * 90) % W, cy + Math.sin(i * 2.1 + t * 3) * 90, 2 + (i % 3), '#fff', 0.8);
  text('觉 醒', W / 2, cy + 128, 30, '#fff', 'center', d.color, 800);
  text(`${d.name} · ${c.branch.name}`, W / 2, cy + 158, 13, '#ffe9a8', 'center', d.color);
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
  text('和巨龙一起，守住龙心', W / 2, 142, 13, '#cfd8ff');
  const n = DRAGONS.length;
  DRAGONS.forEach((d, i) => {
    const hf = humanFig(d, 190);
    const x = 22 + i * ((W - 44 - hf.w * 0.55) / (n - 1)), y = 160 + Math.abs(i - (n - 1) / 2) * 10;
    ctx.save(); ctx.globalAlpha = 0.95; ctx.drawImage(hf.img, x - hf.w * 0.22, y, hf.w, hf.h); ctx.restore();
  });
  const k = Math.floor(t / 2.5) % n, d = DRAGONS[k], df = dragonFig(d, 210);
  const fa = Math.min(1, (t % 2.5) / 0.4) * Math.min(1, (2.5 - (t % 2.5)) / 0.4);
  ctx.save(); ctx.globalAlpha = fa; ctx.shadowColor = d.color; ctx.shadowBlur = 20;
  ctx.drawImage(df.img, W / 2 - df.w / 2, 372, df.w, df.h); ctx.restore();
  text(`${d.name} · ${d.dtype === 'phys' ? '物理' : '法术'}${d.air ? ' · 对空' : ''}`, W / 2, 372 + df.h + 12, 12, d.color, 'center', d.color);
  button('开始守卫', W / 2 - 80, 538, 160, 48, '#ffd45a', () => { newGame(); scene = 'game'; });
  if (best) text(`最好成绩：第 ${best} 波`, W / 2, 602, 11, '#8f98b8');
  text('角色立绘来自《龙心之火》', W / 2, 620, 10, '#5d6584');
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
    text(loadErr ? '载入失败：' + loadErr : '正在描绘巨龙……', W / 2, H / 2 + 4, 13, '#cfd8ff');
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(80, H / 2 + 26, 200, 3);
    ctx.fillStyle = '#ffd45a'; ctx.fillRect(80, H / 2 + 26, 200 * loadP, 3);
  } else if (scene === 'title') {
    drawTitle(now);
  } else {
    update(dt);
    drawGame();
  }
  requestAnimationFrame(frame);
}

function drawGame() {
  ctx.save();
  if (S.shake > 0) ctx.translate((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
  ctx.drawImage(drawBackground(), 0, 0, W, H);
  const placing = S.pick || (S.drag && S.drag.moved && S.drag.def);
  if (placing) {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!canBuild(c, r)) continue;
      star4(c * CELL + CELL / 2, FIELD_Y + r * CELL + CELL / 2, 2.2, placing.color, 0.35 + 0.25 * Math.sin(S.time * 4 + c + r));
    }
  }
  drawHeart(...cellCenter(...HEART));
  if (S.selected) rangeRing(S.selected.x, S.selected.y, stat(S.selected, 'range'), S.selected.def.color);
  const things = [
    ...S.towers.map((t) => ({ y: t.y, f: () => drawTower(t) })),
    ...S.enemies.map((e) => ({ y: e.y + (e.def.fly ? 1000 : 0), f: () => drawEnemy(e) })),
  ];
  things.sort((a, b) => a.y - b.y).forEach((o) => o.f());
  drawFx();
  if (S.drag && S.drag.moved) {
    const [c, r] = dragCell(S.drag.x, S.drag.y);
    if (c >= 0 && c < COLS && r >= 0 && r < ROWS) drawGhost(S.drag.def, c, r, canBuild(c, r) && S.gold >= S.drag.def.cost);
  } else if (S.ghost && S.pick) {
    const { c, r } = S.ghost, ok = S.gold >= S.pick.cost;
    drawGhost(S.pick, c, r, ok);
    const bx = Math.max(4, Math.min(W - 124, c * CELL + CELL / 2 - 60));
    const by = r >= 2 ? FIELD_Y + r * CELL - 78 : FIELD_Y + (r + 1) * CELL + 6;
    button('放下', bx, by, 72, 34, S.pick.color, () => place(S.pick, c, r), ok, String(S.pick.cost));
    button('取消', bx + 76, by, 44, 34, '#8fd8ff', () => { S.ghost = null; });
  }
  ctx.restore();
  drawHud();
  drawPanel();
  const preview = waveIdle() && S.mode !== 'over' && S.mode !== 'win' ? drawWavePreview(PANEL_Y - 22) : false;
  if (S.hint && S.mode !== 'over' && S.mode !== 'win' && !S.sheet) {
    const hy = PANEL_Y - (preview ? 44 : 22);
    ctx.fillStyle = 'rgba(8,10,20,0.6)'; ctx.fillRect(0, hy, W, 22);
    text(S.hint, W / 2, hy + 11, 11, '#e8ecff');
  }
  if (S.sheet) drawSheet();
  if (S.paused) text('已暂停', W / 2, FIELD_Y + FIELD_H / 2, 24, '#fff', 'center', '#8fd8ff', 800);
  if (S.branchPick) drawBranchPick(S.branchPick);
  if (S.cutin) drawCutin();
  if (S.mode === 'over' || S.mode === 'win') drawEnd();
}

resize();
requestAnimationFrame(frame);
loadArt((p) => (loadP = p)).then(() => { scene = 'title'; window.__loaded = true; }).catch((e) => { loadErr = e.message; console.error(e); });

// Hooks for headless checks.
window.__TD__ = {
  get S() { return S; }, DRAGONS, start: () => { newGame(); scene = 'game'; }, startWave,
  place, upgrade, awaken, upCost, branchCost, stat, selectTower, pickCard,
};
