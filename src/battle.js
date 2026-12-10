// One stage: the hero dragon, the towers, walkers and serpent chains.
import {
  W, H, ctx, view, addBtn, text, title, wrap, card, pill, roundBtn, chip, icon, sparkle, hexA, rrect, PAL,
  INK, INK2, INK3, dragonFig, humanFig, faceImg, measure,
} from './core.js';
import {
  HERO, TOWERS, FAMILY, ENEMIES, CHAIN, SEG, STAGES, hpAt, GAP, heroMul, towerStat, towerUpCost, TOWER_MAX_LV, RARITY,
} from './data.js';

export const HUD = 44, CELL = 40, COLS = 9, ROWS = 13;
export const FIELD_Y = HUD, FIELD_H = ROWS * CELL, PANEL_Y = FIELD_Y + FIELD_H, PANEL_H = H - PANEL_Y;
const cellCenter = (c, r) => [c * CELL + CELL / 2, FIELD_Y + r * CELL + CELL / 2];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const TARGETS = [['first', '最前'], ['strong', '最强'], ['close', '最近'], ['last', '最后']];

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
function posAt(route, d) {
  if (d <= 0) return [route.segs[0].x0, route.segs[0].y0];
  for (const s of route.segs) {
    if (d <= s.start + s.len) { const t = (d - s.start) / s.len; return [s.x0 + (s.x1 - s.x0) * t, s.y0 + (s.y1 - s.y0) * t]; }
  }
  const s = route.segs[route.segs.length - 1];
  return [s.x1, s.y1];
}
// Fliers start from the top corner away from the road's entrance and cut across to the heart.
function airRoute(cells) {
  const sx = cells[0][0] < 4 ? 7.4 : 0.6, [hc, hr] = cells[cells.length - 1];
  return makeRoute([[sx, -1.2], [sx * 0.55 + hc * 0.45, hr * 0.33], [(8 - sx) * 0.3 + hc * 0.7, hr * 0.68], [hc, hr]]);
}
function roadCells(cells) {
  const set = new Set();
  for (let i = 0; i < cells.length - 1; i++) {
    let [c, r] = cells[i].map(Math.round);
    const [c1, r1] = cells[i + 1].map(Math.round);
    for (;;) {
      if (r >= 0) set.add(c + ',' + r);
      if (c === c1 && r === r1) break;
      c += Math.sign(c1 - c); r += Math.sign(r1 - r);
    }
  }
  return set;
}

let S = null;
export const battleState = () => S;

// opts: { stage index, hero id, hero profile { lv, stars }, tutorial, nav { finish(win, stars) -> reward, home(), retry(), next() } }
export function createBattle(opts) {
  const st = STAGES[opts.stage];
  const ground = makeRoute(st.route), air = airRoute(st.route);
  const def = HERO[opts.hero], mul = heroMul(opts.lv, opts.stars);
  const heart = cellCenter(...st.route[st.route.length - 1]);
  S = {
    opts, st, si: opts.stage, ground, air, road: roadCells(st.route), heart,
    gold: st.gold, lives: st.lives, wave: 0, cleared: 0,
    spawnQ: [], spawnT: 0, chains: [], enemies: [], towers: [], projs: [], fx: [], texts: [], fields: [], strikes: [],
    hero: {
      def, lv: opts.lv, stars: opts.stars, mul, x: heart[0], y: heart[1] - 150, tx: heart[0], ty: heart[1] - 150,
      cd: 0, face: 1, moved: false,
    },
    ult: 0.35, ultUsed: 0, freezeT: 0,
    speed: 1, paused: false, mode: 'play', time: 0, shake: 0,
    build: null, selTower: null, heroSel: false, heroInfo: false, drag: null, cutin: null, result: null, reason: '',
    tut: opts.tutorial ? { step: 0, t: 0, chainSeen: 0 } : null,
  };
  // Start the hero on open ground near the heart.
  const spot = [[4, 9], [3, 9], [5, 9], [4, 8], [2, 9], [6, 9], [4, 7]].find(([c, r]) => !S.road.has(c + ',' + r)) || [4, 8];
  [S.hero.x, S.hero.y] = cellCenter(...spot); S.hero.tx = S.hero.x; S.hero.ty = S.hero.y;
  bgCache = null;
  return { frame, down, move, up, cancel: () => { S.drag = null; } };
}

// ---- Stats -----------------------------------------------------------------------------------
function heroAtk() {
  const h = S.hero, d = h.def, m = h.mul;
  return {
    x: h.x, y: h.y, kind: d.kind, dtype: d.dtype, air: d.air, color: d.color, hero: true, target: 'first',
    range: d.range * (1 + 0.015 * (h.lv - 1)), rate: d.rate, dmg: (d.dmg || 0) * m, dps: (d.dps || 0) * m,
    splash: d.splash, burn: (d.burn || 0) * m, burnTime: d.burnTime, slow: d.slow, slowTime: d.slowTime,
    armorPierce: d.armorPierce, chain: d.chain, pierce: d.pierce, stun: d.stun,
  };
}
function towerAtk(t) {
  const d = t.def, s = (k) => towerStat(d, t.lv, k);
  return {
    x: t.x, y: t.y, kind: d.kind, dtype: d.dtype, air: d.air, color: d.color, tower: t, target: t.target,
    range: s('range'), rate: d.rate, dmg: s('dmg'), splash: d.splash, slow: s('slow'), slowTime: d.slowTime,
    armorPierce: d.armorPierce, pierce: d.pierce,
  };
}
const rangeWord = (r) => (r < 90 ? '近' : r < 120 ? '中' : '远');
const rateWord = (s) => (s < 0.7 ? '快' : s < 1.4 ? '中' : '慢');
function effectsOf(a) {
  const out = [];
  if (a.splash) out.push('范围爆炸');
  if (a.chain > 1) out.push(`连锁 ${a.chain} 个`);
  if (a.pierce > 1) out.push(`贯穿 ${a.pierce} 个`);
  if (a.slow) out.push(`减速 ${Math.round(a.slow * 100)}%`);
  if (a.burn) out.push('灼烧');
  if (a.armorPierce) out.push(a.armorPierce >= 1 ? '无视护甲' : `无视 ${Math.round(a.armorPierce * 100)}% 护甲`);
  if (a.stun) out.push('眩晕');
  if (a.kind === 'shadow') out.push('光环');
  return out;
}

// ---- Waves -----------------------------------------------------------------------------------
const waveIdle = () => !S.spawnQ.length;
const canStartWave = () => S.mode === 'play' && waveIdle() && S.wave < S.st.waves.length;
function startWave() {
  if (!canStartWave()) return;
  if ((S.enemies.length || S.chains.length) && S.wave > 0) { // calling early pays a little, like Kingdom Rush
    const bonus = 10 + 2 * S.wave;
    S.gold += bonus;
    S.texts.push({ x: 290, y: PANEL_Y - 40, s: `提前开战 +${bonus}`, t: 0, color: '#e8a400' });
  }
  S.wave++;
  const q = [];
  for (const g of S.st.waves[S.wave - 1]) {
    if (g[0] === 'chain') q.push({ chain: { n: g[1], mix: g[2] || 'n', spd: g[3] || 16 } });
    else for (let i = 0; i < g[1]; i++) q.push({ type: g[0] });
  }
  // Walkers interleave by type; bosses come last; chains keep their place.
  const walkers = q.filter((x) => x.type && x.type !== 'boss'), bosses = q.filter((x) => x.type === 'boss'), chains = q.filter((x) => x.chain);
  const mixed = [];
  const byType = {};
  for (const w of walkers) (byType[w.type] ||= []).push(w);
  const lists = Object.values(byType);
  while (lists.some((l) => l.length)) for (const l of lists) if (l.length) mixed.push(l.shift());
  S.spawnQ = chains.length && !walkers.length ? [...chains, ...bosses] : [...(chains[0] ? [chains[0]] : []), ...mixed, ...chains.slice(1), ...bosses];
  S.spawnT = 0.4;
}
function spawnWalker(type) {
  const def = ENEMIES[type], m = hpAt(S.st, S.wave), route = def.fly ? S.air : S.ground;
  const [x, y] = posAt(route, 0);
  S.enemies.push({
    type, def, fly: !!def.fly, route, hp: def.hp * m, max: def.hp * m, d: 0, prog: 0, x, y, r: def.r,
    slowF: 0, slowT: 0, burn: 0, burnT: 0, vuln: 0, vulnT: 0, stunT: 0, hit: 0, wob: Math.random() * 6,
  });
}
function spawnChain(c) {
  S.chains.push({ segs: [], toSpawn: c.n, total: c.n, mix: c.mix, spd: c.spd, route: S.ground, made: 0, hpm: hpAt(S.st, S.wave) });
  if (S.tut) S.tut.chainSeen = S.tut.chainSeen || S.time;
}
function spawnSeg(ch, d) {
  const kindKey = ch.mix[ch.made % ch.mix.length], k = CHAIN.kinds[kindKey], head = ch.made === 0;
  const hp = CHAIN.hp * ch.hpm * (head ? 3 : 1);
  const e = {
    seg: true, ch, kindKey, head, def: { armor: k.armor, mr: k.mr, color: k.color, gold: head ? CHAIN.headGold : CHAIN.gold },
    hp, max: hp, d, prog: 0, x: 0, y: 0, r: head ? CHAIN.r + 2.5 : CHAIN.r, fly: false,
    slowF: 0, slowT: 0, burn: 0, burnT: 0, vuln: 0, vulnT: 0, stunT: 0, hit: 0, wob: Math.random() * 6,
  };
  [e.x, e.y] = posAt(ch.route, d);
  ch.segs.push(e); ch.made++; ch.toSpawn--;
  S.enemies.push(e);
}
// Zuma-style chain: the rearmost connected piece is pushed forward; any piece in front of a gap
// slides back until it rejoins the piece behind it.
function updateChain(ch, dt) {
  const segs = ch.segs;
  if (ch.toSpawn > 0) {
    const tail = segs[segs.length - 1];
    if (!tail || tail.d >= SEG) spawnSeg(ch, tail ? tail.d - SEG : 0);
  }
  if (!segs.length) return;
  const groups = [];
  let s = 0;
  for (let i = 1; i < segs.length; i++) if (segs[i - 1].d - segs[i].d > SEG * 1.25) { groups.push([s, i - 1]); s = i; }
  groups.push([s, segs.length - 1]);
  const [rs, re] = groups[groups.length - 1];
  let slow = 0, stopped = S.freezeT > 0;
  for (let i = rs; i <= re; i++) { const e = segs[i]; if (e.slowT > 0) slow = Math.max(slow, e.slowF); if (e.stunT > 0) stopped = true; }
  segs[re].d += stopped ? 0 : ch.spd * (1 - slow) * dt;
  for (let i = re - 1; i >= rs; i--) segs[i].d = Math.max(segs[i].d, segs[i + 1].d + SEG);
  for (let g = groups.length - 2; g >= 0; g--) {
    const [a, b] = groups[g];
    const back = Math.min(CHAIN.retract * dt, segs[b].d - (segs[b + 1].d + SEG));
    if (back > 0) for (let i = a; i <= b; i++) segs[i].d -= back;
  }
  for (const e of segs) { [e.x, e.y] = posAt(ch.route, e.d); e.prog = e.d / ch.route.len; }
  if (segs[0].d >= ch.route.len - 10) lose('chain');
}
function knockChains(k) {
  for (const ch of S.chains) {
    const segs = ch.segs;
    for (const e of segs) e.d -= k;
    for (let i = segs.length - 1; i >= 0; i--) {
      const floor = i === segs.length - 1 ? 0 : segs[i + 1].d + SEG;
      if (segs[i].d < floor) segs[i].d = floor;
    }
    for (const e of segs) [e.x, e.y] = posAt(ch.route, e.d);
  }
}

// ---- Combat ----------------------------------------------------------------------------------
function damage(e, amt, dtype, armorPierce = 0) {
  if (e.hp <= 0) return;
  const block = dtype === 'phys' ? (e.def.armor || 0) * (1 - Math.min(1, armorPierce)) : (e.def.mr || 0);
  e.hp -= amt * (1 - block) * (1 + (e.vulnT > 0 ? e.vuln : 0));
  if (amt > 2) e.hit = 0.1;
}
const slowE = (e, f, time) => { if (f >= e.slowF || e.slowT <= 0) { e.slowF = f; e.slowT = time; } };
const vulnE = (e, v, time) => { e.vuln = Math.max(e.vulnT > 0 ? e.vuln : 0, v); e.vulnT = Math.max(e.vulnT, time); };
function burst(x, y, color, n, speed = 70) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = 25 + Math.random() * speed;
    S.fx.push({ k: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: 0.35 + Math.random() * 0.3, color });
  }
}
const onField = (e) => e.y > FIELD_Y - 2;
const reach = (a, e) => e.hp > 0 && onField(e) && (!e.fly || a.air);
const inRange = (a, e) => Math.hypot(e.x - a.x, e.y - a.y) <= a.range + e.r * 0.5;
function choose(a, list) {
  if (!list.length) return null;
  const key = {
    first: (e) => e.prog, last: (e) => -e.prog, strong: (e) => e.hp,
    close: (e) => -Math.hypot(e.x - a.x, e.y - a.y),
  }[a.target];
  return list.reduce((p, q) => (key(q) > key(p) ? q : p));
}
function applyEffects(e, a) {
  if (a.slow) slowE(e, a.slow, a.slowTime);
  if (a.burn) { e.burn = Math.max(e.burnT > 0 ? e.burn : 0, a.burn); e.burnT = a.burnTime; }
  if (a.stun) e.stunT = Math.max(e.stunT, a.stun);
}
function lineHits(a, tgt, n, width) {
  const dx = tgt.x - a.x, dy = tgt.y - a.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  const r = a.range + 20;
  if (n <= 1) return { hits: [tgt], end: [tgt.x, tgt.y] };
  const on = S.enemies.filter((e) => reach(a, e)).map((e) => {
    const px = e.x - a.x, py = e.y - a.y;
    return { e, along: px * ux + py * uy, off: Math.abs(px * uy - py * ux) };
  }).filter((o) => o.along > 0 && o.along <= r && o.off <= width + o.e.r * 0.5);
  on.sort((p, q) => p.along - q.along);
  let hits = on.slice(0, n).map((o) => o.e);
  if (!hits.includes(tgt)) hits = [tgt, ...hits].slice(0, n);
  const far = Math.min(r, Math.max(L, ...hits.map((e) => (e.x - a.x) * ux + (e.y - a.y) * uy)));
  return { hits, end: [a.x + ux * far, a.y + uy * far] };
}
const PROJ = {
  arrow: { speed: 420, r: 0 }, orb: { speed: 260, r: 4.5 }, shell: { speed: 190, r: 4.5, lob: 1 },
  frost: { speed: 280, r: 4 }, bullet: { speed: 620, r: 2 }, fire: { speed: 230, r: 5.5 }, ice: { speed: 280, r: 4.5 },
};
// Returns true if it attacked.
function attack(a, src) {
  const list = S.enemies.filter((e) => reach(a, e) && inRange(a, e));
  if (a.kind === 'shadow') {
    if (!list.length) return false;
    const tick = a.dps * a.rate;
    for (const e of list) { damage(e, tick, a.dtype); applyEffects(e, a); }
    S.fx.push({ k: 'ring', x: a.x, y: a.y, r: a.range, t: 0, life: 0.5, color: a.color });
    return true;
  }
  const tgt = choose(a, list);
  if (!tgt) return false;
  src.face = tgt.x < a.x ? -1 : 1;
  src.ang = Math.atan2(tgt.y - a.y, tgt.x - a.x);
  const oy = a.hero ? -26 : -22;
  if (a.kind === 'spear' || a.kind === 'gun' || a.kind === 'bolt') {
    const { hits, end } = lineHits(a, tgt, a.pierce || 1, a.kind === 'gun' ? 8 : 12);
    for (const e of hits) { damage(e, a.dmg, a.dtype, a.armorPierce || 0); applyEffects(e, a); burst(e.x, e.y, a.color, 4); }
    S.fx.push({ k: 'line', x0: a.x, y0: a.y + oy, x1: end[0], y1: end[1], t: 0, life: a.kind === 'spear' ? 0.14 : 0.2, color: a.color, w: a.kind === 'bolt' ? 3.5 : a.hero ? 4 : 2.5 });
  } else if (a.kind === 'thunder') {
    let cur = tgt, px = a.x, py = a.y + oy;
    const hit = new Set([cur]);
    for (let i = 0; i < (a.chain || 1) && cur; i++) {
      damage(cur, a.dmg * Math.pow(0.85, i), a.dtype); applyEffects(cur, a);
      S.fx.push({ k: 'bolt', pts: zigzag(px, py, cur.x, cur.y), t: 0, life: 0.18, color: a.color, w: 2.5 });
      px = cur.x; py = cur.y;
      const next = S.enemies.filter((e) => reach(a, e) && !hit.has(e) && Math.hypot(e.x - px, e.y - py) < 72);
      cur = next.sort((p, q) => Math.hypot(p.x - px, p.y - py) - Math.hypot(q.x - px, q.y - py))[0];
      if (cur) hit.add(cur);
    }
  } else {
    const p = PROJ[a.kind];
    S.projs.push({ x: a.x, y: a.y + oy, sx: a.x, sy: a.y + oy, tgt, tx: tgt.x, ty: tgt.y, speed: p.speed, a, kind: a.kind, r: p.r, lob: p.lob, t: 0 });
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
  const a = p.a;
  if (a.splash) {
    for (const e of S.enemies) {
      if (!reach(a, e) || Math.hypot(e.x - p.tx, e.y - p.ty) > a.splash + e.r * 0.5) continue;
      damage(e, a.dmg, a.dtype, a.armorPierce || 0); applyEffects(e, a);
    }
    S.fx.push({ k: 'ring', x: p.tx, y: p.ty, r: a.splash, t: 0, life: 0.3, color: a.color, fill: true });
    burst(p.tx, p.ty, a.color, 7);
  } else if (p.tgt.hp > 0) {
    damage(p.tgt, a.dmg, a.dtype, a.armorPierce || 0); applyEffects(p.tgt, a);
    burst(p.tx, p.ty, a.color, 3, 40);
  }
}

// ---- Ultimates -------------------------------------------------------------------------------
function useUlt() {
  if (S.ult < 1 || S.mode !== 'play') return;
  const h = S.hero, d = h.def, u = d.ult, m = h.mul;
  S.ult = 0; S.ultUsed++;
  S.cutin = { t: 0 };
  const live = S.enemies.filter((e) => e.hp > 0 && onField(e));
  const strongest = (n) => [...live].sort((a, b) => b.hp - a.hp).slice(0, n);
  if (d.id === 'qinglong') {
    for (const e of live) if (Math.hypot(e.x - h.x, e.y - h.y) <= u.radius) { damage(e, u.dmg * m, 'phys'); burst(e.x, e.y, d.color, 4); }
    knockChains(u.knock);
    S.fx.push({ k: 'ring', x: h.x, y: h.y, r: u.radius, t: 0, life: 0.7, color: d.color, fill: true });
    for (let i = 0; i < 6; i++) { const ang = i / 6 * Math.PI * 2; S.fx.push({ k: 'line', x0: h.x, y0: h.y, x1: h.x + Math.cos(ang) * u.radius, y1: h.y + Math.sin(ang) * u.radius, t: 0, life: 0.35, color: d.color, w: 4 }); }
  } else if (d.id === 'zhulong') {
    S.fields.push({ x: h.x, y: h.y, r: u.radius, dps: u.dps * m, t: 0, life: u.time, color: d.color });
  } else if (d.id === 'xuanming') {
    S.freezeT = u.time;
    for (const e of live) { damage(e, u.dmg * m, 'magic'); e.stunT = Math.max(e.stunT, u.time); }
    S.fx.push({ k: 'flash', t: 0, life: 1.2, color: '#bfe8ff' });
  } else if (d.id === 'yinglong') {
    for (let i = 0; i < u.strikes; i++) S.strikes.push({ t: 0.12 * i, dmg: u.dmg * m, stun: u.stun });
  } else if (d.id === 'fafnir') {
    for (const e of strongest(u.shots)) {
      const before = e.hp > 0;
      damage(e, u.dmg * m, 'phys', 1);
      if (before && e.hp <= 0) { S.gold += u.bounty; S.texts.push({ x: e.x, y: e.y - 18, s: `+${u.bounty}`, t: 0, color: '#e8a400' }); }
      S.fx.push({ k: 'line', x0: h.x, y0: h.y - 26, x1: e.x, y1: e.y, t: 0, life: 0.35, color: d.color, w: 5 });
      burst(e.x, e.y, '#ffd36b', 10);
    }
  } else if (d.id === 'apep') {
    for (const e of live) vulnE(e, u.vuln, u.time);
    knockChains(u.knock);
    S.fx.push({ k: 'flash', t: 0, life: 1.0, color: '#c3a6ff' });
  }
  S.shake = 0.25;
}

// ---- Actions ---------------------------------------------------------------------------------
const towerAt = (c, r) => S.towers.find((t) => t.c === c && t.r === r);
const heartCell = () => S.st.route[S.st.route.length - 1];
const canBuild = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS && !S.road.has(c + ',' + r)
  && !(c === heartCell()[0] && r === heartCell()[1]) && !towerAt(c, r);
const unlockedTowers = () => TOWERS.filter((t) => t.unlock <= S.si + 1);
function build(def, c, r) {
  if (!canBuild(c, r) || S.gold < def.cost) return false;
  S.gold -= def.cost;
  const [x, y] = cellCenter(c, r);
  S.towers.push({ def, c, r, x, y, lv: 1, spent: def.cost, cd: 0, target: 'first', ang: -Math.PI / 2, face: 1, recoil: 0, born: S.time });
  S.fx.push({ k: 'ring', x, y, r: towerStat(def, 1, 'range'), t: 0, life: 0.6, color: def.color });
  burst(x, y + 10, '#ffffff', 10);
  S.build = null;
  return true;
}
function upgradeTower(t) {
  const c = towerUpCost(t.def, t.lv);
  if (t.lv >= TOWER_MAX_LV || S.gold < c) return;
  S.gold -= c; t.spent += c; t.lv++;
  S.fx.push({ k: 'ring', x: t.x, y: t.y, r: 26, t: 0, life: 0.4, color: t.def.color });
  burst(t.x, t.y, '#ffd36b', 10);
}
function sellTower(t) {
  S.gold += Math.round(t.spent * 0.6);
  S.towers = S.towers.filter((x) => x !== t);
  S.selTower = null;
}
function lose(reason) {
  if (S.mode !== 'play') return;
  S.mode = 'lose'; S.reason = reason;
  S.result = { win: false };
  clearUi();
}
function win() {
  S.mode = 'win';
  const L = S.lives / S.st.lives;
  const stars = L >= 0.9 ? 3 : L >= 0.5 ? 2 : 1;
  const reward = S.opts.nav.finish(true, stars);
  S.result = { win: true, stars, reward };
  clearUi();
}
function clearUi() { S.build = null; S.selTower = null; S.heroSel = false; S.heroInfo = false; S.drag = null; S.paused = false; }

// ---- Update ----------------------------------------------------------------------------------
function update(dt) {
  S.time += dt;
  if (S.cutin) { S.cutin.t += dt; if (S.cutin.t > 1.25) S.cutin = null; else dt *= 0.15; }
  if (S.tut) tutorial(dt);
  if (S.mode !== 'play' || S.paused) return;
  dt *= S.speed;

  if (S.spawnQ.length) {
    const busy = S.chains.some((c) => c.toSpawn > 0);
    S.spawnT -= dt;
    if (S.spawnT <= 0 && !(S.spawnQ[0].chain && busy)) {
      const it = S.spawnQ.shift();
      if (it.chain) { spawnChain(it.chain); S.spawnT = 1.2; } else { spawnWalker(it.type); S.spawnT = S.spawnQ.length && S.spawnQ[0].type ? GAP[S.spawnQ[0].type] : 1.5; }
    }
  }
  if (S.freezeT > 0) S.freezeT -= dt;

  for (const e of S.enemies) {
    if (e.hp <= 0) continue;
    if (e.slowT > 0) e.slowT -= dt; else e.slowF = 0;
    if (e.vulnT > 0) e.vulnT -= dt;
    if (e.burnT > 0) { e.burnT -= dt; damage(e, e.burn * dt, 'magic'); }
    if (e.hit > 0) e.hit -= dt;
    if (e.stunT > 0) { e.stunT -= dt; if (!e.seg) continue; }
    if (e.seg || S.freezeT > 0) continue;
    e.d += e.def.speed * (1 - e.slowF) * dt;
    e.prog = e.d / e.route.len;
    [e.x, e.y] = posAt(e.route, e.d);
    if (e.d >= e.route.len && e.hp > 0) {
      e.hp = 0; e.leaked = true;
      S.lives -= e.def.lives;
      S.fx.push({ k: 'ring', x: e.x, y: e.y, r: 40, t: 0, life: 0.4, color: '#ff5f7e' });
      S.shake = 0.3;
    }
  }
  for (const ch of S.chains) updateChain(ch, dt);
  if (S.mode !== 'play') return;

  // fire fields (烛照九幽)
  for (const f of S.fields) {
    f.t += dt;
    for (const e of S.enemies) if (e.hp > 0 && onField(e) && Math.hypot(e.x - f.x, e.y - f.y) <= f.r) { damage(e, f.dps * dt, 'magic'); e.burnT = Math.max(e.burnT, 0.3); }
  }
  S.fields = S.fields.filter((f) => f.t < f.life);
  // sky strikes (应龙裂空)
  for (const s of S.strikes) {
    s.t -= dt;
    if (s.t > 0) continue;
    s.done = true;
    const live = S.enemies.filter((e) => e.hp > 0 && onField(e));
    const e = live.sort((a, b) => b.hp - a.hp)[0];
    if (!e) continue;
    damage(e, s.dmg, 'magic'); e.stunT = Math.max(e.stunT, s.stun);
    S.fx.push({ k: 'bolt', pts: zigzag(e.x + (Math.random() - 0.5) * 30, FIELD_Y, e.x, e.y), t: 0, life: 0.25, color: S.hero.def.color, w: 4 });
    burst(e.x, e.y, '#ffffff', 6);
  }
  S.strikes = S.strikes.filter((s) => !s.done);

  // deaths
  for (const e of S.enemies) {
    if (e.hp > 0 || e.dead) continue;
    e.dead = true;
    if (e.leaked) continue;
    S.gold += e.def.gold;
    S.ult = Math.min(1, S.ult + 0.006);
    S.texts.push({ x: e.x, y: e.y - 10, s: '+' + e.def.gold, t: 0, color: '#e8a400' });
    burst(e.x, e.y, e.seg ? e.def.color : e.def.color, e.seg ? 6 : 10);
  }
  S.enemies = S.enemies.filter((e) => e.hp > 0);
  for (const ch of S.chains) ch.segs = ch.segs.filter((e) => e.hp > 0);
  S.chains = S.chains.filter((ch) => ch.segs.length || ch.toSpawn > 0);

  // hero: fly toward the target point, attack whatever is in range on the way
  const h = S.hero, hd = Math.hypot(h.tx - h.x, h.ty - h.y);
  if (hd > 1) { const st = Math.min(hd, 130 * dt); h.x += (h.tx - h.x) / hd * st; h.y += (h.ty - h.y) / hd * st; h.face = h.tx < h.x ? -1 : 1; }
  h.cd -= dt;
  if (h.cd <= 0) { const a = heroAtk(); if (attack(a, h)) h.cd = a.rate; }
  S.ult = Math.min(1, S.ult + dt / h.def.ult.cd);

  for (const t of S.towers) {
    t.cd -= dt;
    if (t.cd <= 0) { const a = towerAtk(t); if (attack(a, t)) { t.cd = a.rate; t.recoil = 0.12; } }
    if (t.recoil > 0) t.recoil -= dt;
  }
  for (const p of S.projs) {
    p.t += dt;
    if (p.tgt.hp > 0) { p.tx = p.tgt.x; p.ty = p.tgt.y; }
    const dx = p.tx - p.x, dy = p.ty - p.y, dd = Math.hypot(dx, dy), step = p.speed * dt;
    if (dd <= step) { landProj(p); p.done = true; } else { p.x += dx / dd * step; p.y += dy / dd * step; }
    if (p.t > 3) p.done = true;
  }
  S.projs = S.projs.filter((p) => !p.done);

  for (const f of S.fx) { f.t += dt; if (f.k === 'spark') { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.92; f.vy *= 0.92; } }
  S.fx = S.fx.filter((f) => f.t < f.life);
  for (const x of S.texts) { x.t += dt; x.y -= 22 * dt; }
  S.texts = S.texts.filter((x) => x.t < 0.9);
  if (S.shake > 0) S.shake -= dt;

  if (S.lives <= 0) { S.lives = 0; lose('lives'); return; }
  if (S.cleared < S.wave && !S.spawnQ.length && !S.enemies.length && !S.chains.length) {
    S.cleared = S.wave;
    const bonus = 20 + 4 * S.wave;
    S.gold += bonus;
    S.texts.push({ x: W / 2, y: FIELD_Y + FIELD_H / 2, s: `第 ${S.wave} 波守住了  +${bonus}`, t: 0, color: '#e8a400', big: true });
    if (S.wave >= S.st.waves.length) win();
  }
}

// ---- Tutorial (stage 1, first time) ------------------------------------------------------------
const TUT = [
  { say: '先点路边的空地，选「箭塔」造一座。', done: () => S.towers.length > 0 },
  { say: '造好了就点右下角的「开战」，敌人会沿着路走过来。', done: () => S.wave > 0 },
  { say: '点一下我，再点别处的地面，我就会飞过去帮忙。', done: () => S.hero.moved },
  { say: '大招充好了！点左下角发光的按钮。', when: () => S.ult >= 1, done: () => S.ultUsed > 0 },
  { say: '魇蛇是一整条连着的。打断它中间，前面那段就会缩回去；蛇头碰到龙心就输了。', when: () => S.tut.chainSeen, done: () => S.time - S.tut.chainSeen > 9 },
];
function tutorial(dt) {
  const T = S.tut;
  while (T.step < TUT.length && TUT[T.step].done()) T.step++;
  T.t += dt;
}
function tutLine() {
  const T = S.tut;
  if (!T || T.step >= TUT.length || S.mode !== 'play') return null;
  const s = TUT[T.step];
  if (s.when && !s.when()) {
    // show a later line that is ready, if any
    const later = TUT.slice(T.step + 1).find((x) => x.when && x.when() && !x.done());
    return later ? later.say : null;
  }
  return s.say;
}

// ---- Input -----------------------------------------------------------------------------------
const inField = (x, y) => y >= FIELD_Y && y < PANEL_Y && x >= 0 && x < W;
const clampField = (x, y) => [Math.max(16, Math.min(W - 16, x)), Math.max(FIELD_Y + 20, Math.min(PANEL_Y - 8, y))];
const nearHero = (x, y) => Math.hypot(x - S.hero.x, y - (S.hero.y - 22)) < 30;
function down(x, y) {
  if (S.mode !== 'play' || S.paused || S.cutin) return;
  if (!inField(x, y)) return;
  S.drag = { hero: nearHero(x, y), x0: x, y0: y, x, y, moved: false };
}
function move(x, y) {
  const d = S && S.drag;
  if (!d) return;
  d.x = x; d.y = y;
  if (Math.hypot(x - d.x0, y - d.y0) > 10) d.moved = true;
}
function up(x, y) {
  const d = S && S.drag;
  if (!d) return;
  S.drag = null;
  if (d.hero && d.moved) { sendHero(x, y); return; }
  if (d.hero && !d.moved) { S.heroSel = !S.heroSel; S.heroInfo = S.heroSel; S.build = null; S.selTower = null; return; }
  if (!d.moved) tapField(d.x0, d.y0);
}
function sendHero(x, y) {
  [S.hero.tx, S.hero.ty] = clampField(x, y);
  S.hero.moved = true; S.heroSel = false; S.heroInfo = false;
  S.fx.push({ k: 'ring', x: S.hero.tx, y: S.hero.ty, r: 14, t: 0, life: 0.5, color: S.hero.def.color });
}
function tapField(x, y) {
  if (S.heroSel) { sendHero(x, y); return; }
  const c = Math.floor(x / CELL), r = Math.floor((y - FIELD_Y) / CELL);
  const t = towerAt(c, r);
  S.heroInfo = false;
  if (t) { S.selTower = S.selTower === t ? null : t; S.build = null; return; }
  S.selTower = null;
  if (canBuild(c, r)) {
    const keep = S.build && S.build.sel;
    S.build = { c, r, sel: keep || (unlockedTowers().length === 1 ? unlockedTowers()[0] : null) };
    return;
  }
  S.build = null;
}

// ---- Drawing ---------------------------------------------------------------------------------
let bgCache = null, bgKey = '';
function drawBackground() {
  const key = `${view.gen}|${S.si}`;
  if (bgCache && bgKey === key) return bgCache;
  const c = document.createElement('canvas');
  c.width = W * view.RES; c.height = H * view.RES;
  const b = c.getContext('2d');
  b.scale(view.RES, view.RES);
  const g = b.createLinearGradient(0, FIELD_Y, 0, PANEL_Y);
  g.addColorStop(0, '#b6e688'); g.addColorStop(1, '#8fd27a');
  b.fillStyle = g; b.fillRect(0, 0, W, H);
  let seed = 7 + S.si * 31;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let r = 0; r < ROWS; r++) for (let cc = 0; cc < COLS; cc++) {
    if ((cc + r) % 2) { b.fillStyle = 'rgba(255,255,255,0.07)'; b.fillRect(cc * CELL, FIELD_Y + r * CELL, CELL, CELL); }
  }
  // grass tufts and flowers
  for (let i = 0; i < 220; i++) {
    const x = rnd() * W, y = FIELD_Y + rnd() * FIELD_H;
    b.strokeStyle = `rgba(70,150,70,${0.25 + rnd() * 0.25})`; b.lineWidth = 1.2; b.lineCap = 'round';
    b.beginPath(); b.moveTo(x - 2, y); b.lineTo(x - 3, y - 4); b.moveTo(x, y); b.lineTo(x, y - 5); b.moveTo(x + 2, y); b.lineTo(x + 3, y - 4); b.stroke();
  }
  for (let i = 0; i < 60; i++) {
    const x = rnd() * W, y = FIELD_Y + rnd() * FIELD_H;
    b.fillStyle = ['#ffffff', '#ffd6e8', '#fff2a8', '#ffc0a8'][i % 4];
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; b.beginPath(); b.arc(x + Math.cos(a) * 1.8, y + Math.sin(a) * 1.8, 1.3, 0, Math.PI * 2); b.fill(); }
    b.fillStyle = '#ffb400'; b.beginPath(); b.arc(x, y, 1, 0, Math.PI * 2); b.fill();
  }
  // the road
  const road = () => { b.beginPath(); S.ground.pts.forEach(([x, y], i) => (i ? b.lineTo(x, y) : b.moveTo(x, y))); };
  b.lineCap = 'round'; b.lineJoin = 'round';
  b.strokeStyle = 'rgba(120,90,40,0.18)'; b.lineWidth = CELL + 4; b.save(); b.translate(0, 3); road(); b.stroke(); b.restore();
  b.strokeStyle = '#dcb978'; b.lineWidth = CELL + 2; road(); b.stroke();
  b.strokeStyle = '#f3dcaa'; b.lineWidth = CELL - 8; road(); b.stroke();
  for (let i = 0; i < 160; i++) {
    const [x, y] = posAt(S.ground, rnd() * S.ground.len);
    b.fillStyle = `rgba(180,140,80,${0.18 + rnd() * 0.2})`;
    b.beginPath(); b.ellipse(x + (rnd() - 0.5) * 24, y + (rnd() - 0.5) * 24, 1.5 + rnd() * 2.5, 1 + rnd() * 1.5, 0, 0, Math.PI * 2); b.fill();
  }
  // the fliers' route, faint
  b.save(); b.strokeStyle = 'rgba(255,111,168,0.45)'; b.lineWidth = 1.6; b.setLineDash([2, 7]);
  b.beginPath(); S.air.pts.forEach(([x, y], i) => (i ? b.lineTo(x, y) : b.moveTo(x, y))); b.stroke(); b.restore();
  bgCache = c; bgKey = key;
  return c;
}

function drawHeart() {
  const [x, y] = S.heart, p = 1 + Math.sin(S.time * 3) * 0.05;
  ctx.save();
  ctx.fillStyle = 'rgba(80,90,120,0.25)'; ctx.beginPath(); ctx.ellipse(x, y + 14, 18, 6, 0, 0, Math.PI * 2); ctx.fill();
  const ped = ctx.createLinearGradient(0, y + 2, 0, y + 16);
  ped.addColorStop(0, '#ffffff'); ped.addColorStop(1, '#cfd6e6');
  ctx.fillStyle = ped; rrect(x - 14, y + 4, 28, 10, 4); ctx.fill();
  const g = ctx.createRadialGradient(x, y - 6, 2, x, y - 6, 34);
  g.addColorStop(0, 'rgba(255,140,180,0.55)'); g.addColorStop(1, 'rgba(255,140,180,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y - 6, 34, 0, Math.PI * 2); ctx.fill();
  ctx.translate(x, y - 8); ctx.scale(p, p);
  const cg = ctx.createLinearGradient(-10, -16, 10, 14);
  cg.addColorStop(0, '#ffd1e3'); cg.addColorStop(0.5, '#ff6fa8'); cg.addColorStop(1, '#d23a7a');
  ctx.fillStyle = cg; ctx.shadowColor = '#ff6fa8'; ctx.shadowBlur = 14;
  ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(11, -2); ctx.lineTo(0, 14); ctx.lineTo(-11, -2); ctx.closePath(); ctx.fill();
  ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(5, -3); ctx.lineTo(0, 3); ctx.lineTo(-4, -3); ctx.closePath(); ctx.fill();
  ctx.restore();
  for (let i = 0; i < 3; i++) {
    const a = S.time * 1.4 + i * 2.1;
    sparkle(x + Math.cos(a) * 20, y - 10 + Math.sin(a) * 8, 2.5, '#fff', 0.6 + 0.4 * Math.sin(a * 2));
  }
}

// Procedural tower art; (x, y) is the cell centre. Also used for the build cards.
export function drawTowerArt(def, x, y, lv = 1, ang = -Math.PI / 2, time = 0, s = 1) {
  ctx.save();
  ctx.translate(x, y + 14 * s); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(60,80,50,0.25)'; ctx.beginPath(); ctx.ellipse(0, 2, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
  const stone = (w, h, top = '#f4f1ea', bot = '#cfc6b4') => {
    const g = ctx.createLinearGradient(0, -h, 0, 0); g.addColorStop(0, top); g.addColorStop(1, bot);
    ctx.fillStyle = g; rrect(-w / 2, -h, w, h, 3); ctx.fill();
  };
  const wood = (x0, y0, w, h) => { ctx.fillStyle = '#b67a3c'; ctx.fillRect(x0, y0, w, h); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(x0, y0, w * 0.35, h); };
  const id = def.id;
  if (id === 'arrow') {
    stone(24, 8);
    wood(-10, -26, 4, 18); wood(6, -26, 4, 18);
    ctx.fillStyle = '#9c6430'; ctx.fillRect(-12, -28, 24, 4);
    ctx.fillStyle = lv >= 2 ? '#e2553f' : '#d86a3a';
    ctx.beginPath(); ctx.moveTo(-14, -28); ctx.lineTo(0, -42 - lv * 2); ctx.lineTo(14, -28); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.moveTo(-14, -28); ctx.lineTo(0, -42 - lv * 2); ctx.lineTo(-4, -28); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a5a3a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -42 - lv * 2); ctx.lineTo(0, -50 - lv * 2); ctx.stroke();
    ctx.fillStyle = '#ffd36b'; ctx.beginPath(); ctx.moveTo(0, -50 - lv * 2); ctx.lineTo(8 + Math.sin(time * 5) * 1.5, -47 - lv * 2); ctx.lineTo(0, -44 - lv * 2); ctx.fill();
  } else if (id === 'ballista') {
    stone(28, 7, '#e9dcc4', '#bfa882');
    wood(-12, -13, 24, 6);
    ctx.save(); ctx.translate(0, -16); ctx.rotate(ang + Math.PI / 2);
    ctx.fillStyle = '#8a5a2b'; ctx.fillRect(-2.5, -14, 5, 24);
    ctx.strokeStyle = '#6b4220'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-15, -6); ctx.quadraticCurveTo(0, -16, 15, -6); ctx.stroke();
    ctx.strokeStyle = '#efe6d2'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-15, -6); ctx.lineTo(0, 4); ctx.lineTo(15, -6); ctx.stroke();
    ctx.fillStyle = '#d8d8e0'; ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(3, -14); ctx.lineTo(-3, -14); ctx.fill();
    ctx.restore();
  } else if (id === 'arcane') {
    stone(22, 8);
    const g = ctx.createLinearGradient(-8, 0, 8, 0); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#d7d0ee');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-8, -8); ctx.lineTo(-5, -30); ctx.lineTo(5, -30); ctx.lineTo(8, -8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b9a6ff'; ctx.fillRect(-6, -32, 12, 3);
    const bob = Math.sin(time * 3) * 2, cy = -42 + bob, cr = 6 + lv;
    const cg = ctx.createRadialGradient(0, cy, 1, 0, cy, cr * 2.6);
    cg.addColorStop(0, 'rgba(195,166,255,0.8)'); cg.addColorStop(1, 'rgba(195,166,255,0)');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(0, cy, cr * 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8b63ff'; ctx.beginPath(); ctx.moveTo(0, cy - cr * 1.3); ctx.lineTo(cr * 0.8, cy); ctx.lineTo(0, cy + cr * 1.3); ctx.lineTo(-cr * 0.8, cy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.moveTo(0, cy - cr * 1.1); ctx.lineTo(cr * 0.35, cy - 1); ctx.lineTo(0, cy + 2); ctx.closePath(); ctx.fill();
  } else if (id === 'frost') {
    stone(24, 8, '#f2f7ff', '#c2d2e6');
    const crystal = (cx, h, w, tilt) => {
      ctx.save(); ctx.translate(cx, -8); ctx.rotate(tilt);
      const g = ctx.createLinearGradient(-w, 0, w, 0); g.addColorStop(0, '#e6f7ff'); g.addColorStop(1, '#5fc2ff');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-w, 0); ctx.lineTo(-w * 0.8, -h * 0.8); ctx.lineTo(0, -h); ctx.lineTo(w * 0.8, -h * 0.8); ctx.lineTo(w, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    };
    crystal(-7, 18, 4, -0.3); crystal(7, 16, 4, 0.3); crystal(0, 26 + lv * 3, 6, 0);
    sparkle(Math.sin(time * 2) * 6, -30 - lv * 3, 2.5, '#ffffff', 0.8);
  } else if (id === 'cannon') {
    const g = ctx.createLinearGradient(0, -14, 0, 0); g.addColorStop(0, '#e9e4da'); g.addColorStop(1, '#b8ae9c');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, -6, 15, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#a99d88'; ctx.beginPath(); ctx.ellipse(0, -9, 11, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(0, -12); ctx.rotate(ang);
    ctx.fillStyle = '#4b4f5c'; rrect(-4, -5 - lv * 0.5, 22 + lv * 2, 10 + lv, 4); ctx.fill();
    ctx.fillStyle = '#6a7080'; rrect(16 + lv * 2, -6 - lv * 0.5, 5, 12 + lv, 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(0, -4, 16, 2);
    ctx.restore();
    ctx.fillStyle = '#5a5f6e'; ctx.beginPath(); ctx.arc(0, -12, 5, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'musket') {
    const g = ctx.createLinearGradient(0, -30, 0, 0); g.addColorStop(0, '#ff9e6e'); g.addColorStop(1, '#d86a3a');
    ctx.fillStyle = g; rrect(-12, -28, 24, 28, 3); ctx.fill();
    ctx.fillStyle = 'rgba(120,50,20,0.25)';
    for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) ctx.fillRect(-11 + k * 8 + (r % 2) * 4, -26 + r * 7, 6, 1);
    ctx.fillStyle = '#ff9e6e';
    for (let k = 0; k < 3; k++) ctx.fillRect(-12 + k * 9, -33, 6, 6);
    ctx.save(); ctx.translate(0, -22); ctx.rotate(ang);
    ctx.fillStyle = '#3c3f4a'; ctx.fillRect(4, -4, 14, 3); ctx.fillRect(4, 1, 14, 3);
    ctx.restore();
    if (lv >= 2) { ctx.fillStyle = '#ffd36b'; ctx.fillRect(-2, -40, 4, 6); }
  }
  ctx.restore();
}

function drawTower(t) {
  const sel = S.selTower === t;
  const pop = Math.min(1, (S.time - t.born) / 0.3);
  ctx.save(); ctx.translate(t.x, t.y + 14); ctx.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop); ctx.translate(-t.x, -t.y - 14);
  if (sel) { ctx.save(); ctx.fillStyle = hexA(t.def.color, 0.35); ctx.beginPath(); ctx.ellipse(t.x, t.y + 15, 18, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
  drawTowerArt(t.def, t.x, t.y - (t.recoil > 0 ? 1.5 : 0), t.lv, t.ang, S.time);
  ctx.restore();
  for (let i = 0; i < t.lv; i++) icon.star(t.x - (t.lv - 1) * 5 + i * 10, t.y + 17, 3.6, true);
}

function drawHero() {
  const h = S.hero, d = h.def, bob = Math.sin(S.time * 2.4) * 3;
  const wdt = 70 + h.lv * 1.5;
  ctx.save();
  ctx.fillStyle = 'rgba(50,70,40,0.25)'; ctx.beginPath(); ctx.ellipse(h.x, h.y + 4, 22, 7, 0, 0, Math.PI * 2); ctx.fill();
  if (S.heroSel) {
    const pr = 26 + Math.sin(S.time * 6) * 3;
    ctx.strokeStyle = hexA(d.color, 0.9); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.ellipse(h.x, h.y + 4, pr, pr * 0.35, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
  const f = dragonFig(d.id, wdt);
  ctx.save();
  ctx.translate(h.x, h.y - 6 + bob);
  ctx.scale((d.faces === 'R' ? 1 : -1) * h.face, 1);
  ctx.shadowColor = 'rgba(255,255,255,0.9)'; ctx.shadowBlur = 6;
  ctx.drawImage(f.img, -f.w / 2, -f.h, f.w, f.h);
  ctx.restore();
  if (Math.hypot(h.tx - h.x, h.ty - h.y) > 4) {
    ctx.save(); ctx.strokeStyle = hexA(d.color, 0.6); ctx.setLineDash([3, 5]); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(h.tx, h.ty); ctx.stroke(); ctx.restore();
    icon.star(h.tx, h.ty, 5, true, d.color);
  }
}

function enemyShape(type, r, time) {
  ctx.beginPath();
  if (type === 'brute') {
    ctx.moveTo(-r, r * 0.6); ctx.lineTo(-r * 0.8, -r * 0.7); ctx.lineTo(0, -r); ctx.lineTo(r * 0.8, -r * 0.7); ctx.lineTo(r, r * 0.6); ctx.closePath();
  } else if (type === 'runner') {
    ctx.moveTo(0, -r * 1.2); ctx.lineTo(r, r * 0.8); ctx.lineTo(-r, r * 0.8); ctx.closePath();
  } else if (type === 'boss') {
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + time * 0.6; const rr = i % 2 ? r * 0.8 : r * 1.1; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath();
  } else if (type === 'ghost') {
    ctx.arc(0, -r * 0.2, r, Math.PI, 0);
    for (let i = 0; i <= 4; i++) ctx.lineTo(r - i * r / 2, r * 0.9 + (i % 2 ? -r * 0.35 : 0) + Math.sin(time * 6 + i) * 1.5);
    ctx.closePath();
  } else if (type === 'bat') {
    const flap = Math.sin(time * 14) * r * 0.5;
    ctx.moveTo(0, -r * 0.6); ctx.lineTo(r * 1.6, -r * 0.4 - flap); ctx.lineTo(r * 0.9, r * 0.2); ctx.lineTo(r * 0.4, r * 0.1);
    ctx.lineTo(0, r * 0.7); ctx.lineTo(-r * 0.4, r * 0.1); ctx.lineTo(-r * 0.9, r * 0.2); ctx.lineTo(-r * 1.6, -r * 0.4 - flap); ctx.closePath();
  } else ctx.arc(0, 0, r, 0, Math.PI * 2);
}
// Enemy body at the origin; used on the field and in previews.
export function enemyBody(type, color, r, time, flash = false) {
  ctx.save();
  enemyShape(type, r, time);
  const g = ctx.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, flash ? '#ffffff' : lighten(color, 0.35)); g.addColorStop(1, flash ? '#ffffff' : color);
  ctx.fillStyle = g; if (type === 'ghost') ctx.globalAlpha *= 0.85; ctx.fill();
  ctx.globalAlpha = 1; ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(40,30,70,0.55)'; ctx.stroke();
  // eyes
  const ey = -r * 0.12, ex = r * 0.34, er = Math.max(1.6, r * 0.2);
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-ex, ey, er, 0, Math.PI * 2); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2b2140'; ctx.beginPath(); ctx.arc(-ex, ey + 0.4, er * 0.55, 0, Math.PI * 2); ctx.arc(ex, ey + 0.4, er * 0.55, 0, Math.PI * 2); ctx.fill();
  if (type === 'boss') {
    ctx.fillStyle = '#ffd36b';
    ctx.beginPath(); ctx.moveTo(-r * 0.6, -r * 0.8); ctx.lineTo(-r * 0.4, -r * 1.4); ctx.lineTo(-r * 0.15, -r * 0.85); ctx.lineTo(r * 0.15, -r * 1.5); ctx.lineTo(r * 0.4, -r * 0.85); ctx.lineTo(r * 0.6, -r * 1.4); ctx.lineTo(r * 0.7, -r * 0.8); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
function lighten(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return `rgb(${Math.round(r + (255 - r) * f)},${Math.round(g + (255 - g) * f)},${Math.round(b + (255 - b) * f)})`;
}
function statusMarks(e, r) {
  if (e.slowT > 0 || S.freezeT > 0) { ctx.strokeStyle = 'rgba(76,182,255,0.9)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, r + 3, 0, Math.PI * 2); ctx.stroke(); }
  if (e.burnT > 0) for (let i = 0; i < 2; i++) { const fx = (Math.sin(S.time * 9 + i * 3 + e.wob) * r * 0.6); ctx.fillStyle = i ? '#ffb347' : '#ff6a3d'; ctx.beginPath(); ctx.ellipse(fx, -r - 2 - i * 2, 2, 3.5, 0, 0, Math.PI * 2); ctx.fill(); }
  if (e.vulnT > 0) { ctx.strokeStyle = 'rgba(155,92,255,0.85)'; ctx.lineWidth = 1.2; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.arc(0, 0, r + 5, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
  if (e.stunT > 0 && S.freezeT <= 0) for (let i = 0; i < 3; i++) icon.star(Math.cos(S.time * 6 + i * 2.1) * r, -r - 5 + Math.sin(S.time * 6 + i * 2.1) * 2.5, 2.6, true, '#ffd36b');
}
function hpBar(e, lift = 0) {
  if (e.hp >= e.max) return;
  const w = e.r * 2 + 6, x = e.x - w / 2, y = e.y - e.r - 9 - lift;
  ctx.fillStyle = 'rgba(40,40,60,0.45)'; rrect(x - 1, y - 1, w + 2, 5, 2.5); ctx.fill();
  const f = Math.max(0, e.hp / e.max);
  ctx.fillStyle = f > 0.5 ? '#4cd964' : f > 0.25 ? '#ffc93c' : '#ff5f7e';
  rrect(x, y, w * f, 3, 1.5); ctx.fill();
}
function drawWalker(e) {
  const d = e.def, fly = e.fly, bob = Math.sin(S.time * (fly ? 5 : 8) + e.wob) * (fly ? 3 : 1.5);
  const lift = fly ? 16 : 0;
  ctx.save();
  ctx.fillStyle = 'rgba(40,50,30,0.25)'; ctx.beginPath(); ctx.ellipse(e.x, e.y + e.r * 0.8, e.r * (fly ? 0.7 : 1), e.r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.translate(e.x, e.y + bob - lift);
  enemyBody(e.type, d.color, e.r, S.time + e.wob, e.hit > 0);
  statusMarks(e, e.r);
  ctx.restore();
  hpBar(e, lift);
}
function drawChain(ch) {
  const segs = ch.segs;
  if (!segs.length) return;
  // spine through each connected piece
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  let start = 0;
  for (let i = 1; i <= segs.length; i++) {
    if (i === segs.length || segs[i - 1].d - segs[i].d > SEG * 1.25) {
      if (i - start > 1) {
        ctx.beginPath();
        for (let k = start; k < i; k++) (k === start ? ctx.moveTo(segs[k].x, segs[k].y) : ctx.lineTo(segs[k].x, segs[k].y));
        ctx.strokeStyle = 'rgba(60,40,110,0.55)'; ctx.lineWidth = CHAIN.r * 1.7; ctx.stroke();
      }
      start = i;
    }
  }
  ctx.restore();
  for (let i = segs.length - 1; i >= 0; i--) {
    const e = segs[i], front = i === 0 || segs[i - 1].d - e.d > SEG * 1.25;
    ctx.save(); ctx.translate(e.x, e.y);
    const g = ctx.createRadialGradient(-e.r * 0.35, -e.r * 0.35, 1, 0, 0, e.r);
    g.addColorStop(0, e.hit > 0 ? '#ffffff' : lighten(e.def.color, 0.55)); g.addColorStop(1, e.hit > 0 ? '#ffffff' : e.def.color);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(40,30,70,0.5)'; ctx.lineWidth = 1.2; ctx.stroke();
    if (e.kindKey === 'A') { ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, e.r * 0.55, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
    if (e.kindKey === 'M') sparkle(0, 0, e.r * 0.5, '#ffffff', 0.85);
    if (front) {
      const hr = e.r;
      if (e.head) {
        ctx.fillStyle = '#ffd36b';
        ctx.beginPath(); ctx.moveTo(-hr * 0.7, -hr * 0.6); ctx.lineTo(-hr * 0.9, -hr * 1.5); ctx.lineTo(-hr * 0.25, -hr * 0.85); ctx.fill();
        ctx.beginPath(); ctx.moveTo(hr * 0.7, -hr * 0.6); ctx.lineTo(hr * 0.9, -hr * 1.5); ctx.lineTo(hr * 0.25, -hr * 0.85); ctx.fill();
      }
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-hr * 0.35, -hr * 0.1, hr * 0.28, 0, Math.PI * 2); ctx.arc(hr * 0.35, -hr * 0.1, hr * 0.28, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d23a7a'; ctx.beginPath(); ctx.arc(-hr * 0.35, -hr * 0.05, hr * 0.14, 0, Math.PI * 2); ctx.arc(hr * 0.35, -hr * 0.05, hr * 0.14, 0, Math.PI * 2); ctx.fill();
    }
    statusMarks(e, e.r);
    ctx.restore();
    if (e.head) hpBar(e);
  }
}

function drawProj(p) {
  const c = p.a.color;
  ctx.save();
  if (p.kind === 'arrow' || p.kind === 'bullet') {
    const dx = p.tx - p.x, dy = p.ty - p.y, L = Math.hypot(dx, dy) || 1, len = p.kind === 'arrow' ? 9 : 6;
    ctx.strokeStyle = p.kind === 'arrow' ? '#7a5a3a' : '#ffcf5a'; ctx.lineWidth = p.kind === 'arrow' ? 1.6 : 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(p.x - dx / L * len, p.y - dy / L * len); ctx.lineTo(p.x, p.y); ctx.stroke();
  } else {
    let y = p.y;
    if (p.lob) { const tot = Math.hypot(p.tx - p.sx, p.ty - p.sy) || 1, done = Math.hypot(p.x - p.sx, p.y - p.sy) / tot; y -= Math.sin(Math.min(1, done) * Math.PI) * 26; }
    ctx.fillStyle = p.kind === 'shell' ? '#3c3f4a' : c;
    if (p.kind !== 'shell') { ctx.shadowColor = c; ctx.shadowBlur = 10; }
    ctx.beginPath(); ctx.arc(p.x, y, p.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(p.x - p.r * 0.3, y - p.r * 0.3, p.r * 0.38, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawFx() {
  for (const f of S.fields) {
    const a = Math.min(1, (f.life - f.t) / 0.6);
    ctx.save(); ctx.globalAlpha = 0.55 * a;
    const g = ctx.createRadialGradient(f.x, f.y, 4, f.x, f.y, f.r);
    g.addColorStop(0, 'rgba(255,210,120,0.9)'); g.addColorStop(0.6, 'rgba(255,120,60,0.55)'); g.addColorStop(1, 'rgba(255,90,50,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(f.x, f.y, f.r, f.r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    for (let i = 0; i < 6; i++) {
      const ang = i * 1.05 + f.t * 0.7, rr = f.r * (0.3 + 0.5 * ((i * 37) % 10) / 10);
      ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = i % 2 ? '#ffb347' : '#ff6a3d';
      ctx.beginPath(); ctx.ellipse(f.x + Math.cos(ang) * rr, f.y + Math.sin(ang) * rr * 0.8 - Math.abs(Math.sin(S.time * 8 + i)) * 4, 3, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
  for (const f of S.fx) {
    const a = 1 - f.t / f.life;
    ctx.save(); ctx.globalAlpha = a;
    if (f.k === 'spark') { ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(f.x, f.y, 1.8, 0, Math.PI * 2); ctx.fill(); }
    else if (f.k === 'ring') {
      const r = f.r * (f.fill ? 0.4 + 0.6 * (f.t / f.life) : 1);
      ctx.strokeStyle = f.color; ctx.lineWidth = 2;
      if (f.fill) { ctx.fillStyle = hexA(f.color, 0.25 * a); ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, Math.PI * 2); ctx.fill(); }
      ctx.beginPath(); ctx.arc(f.x, f.y, r * (f.fill ? 1 : 0.85 + 0.15 * (f.t / f.life)), 0, Math.PI * 2); ctx.stroke();
    } else if (f.k === 'line') {
      ctx.strokeStyle = f.color; ctx.lineWidth = f.w; ctx.lineCap = 'round'; ctx.shadowColor = f.color; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.moveTo(f.x0, f.y0); ctx.lineTo(f.x1, f.y1); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = f.w * 0.35; ctx.stroke();
    } else if (f.k === 'bolt') {
      ctx.strokeStyle = f.color; ctx.lineWidth = f.w; ctx.shadowColor = f.color; ctx.shadowBlur = 10; ctx.lineJoin = 'round';
      ctx.beginPath(); f.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
    } else if (f.k === 'flash') {
      ctx.globalAlpha = a * 0.45; ctx.fillStyle = f.color; ctx.fillRect(0, FIELD_Y, W, FIELD_H);
    }
    ctx.restore();
  }
  for (const p of S.projs) drawProj(p);
  for (const x of S.texts) {
    ctx.save(); ctx.globalAlpha = Math.min(1, 2 * (1 - x.t / 0.9));
    if (x.big) title(x.s, x.x, x.y, 17, '#fff', 'rgba(200,120,20,0.6)');
    else text(x.s, x.x, x.y, 11, x.color, 'center', 800, 'rgba(255,255,255,0.9)');
    ctx.restore();
  }
}

function rangeRing(x, y, r, color, ok = true) {
  ctx.save();
  const c = ok ? color : '#ff5f7e';
  ctx.fillStyle = hexA(c, 0.13); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = hexA(c, 0.9); ctx.setLineDash([6, 5]); ctx.lineDashOffset = -S.time * 12; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

// ---- HUD and panels --------------------------------------------------------------------------
function drawHud() {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.86)'; ctx.fillRect(0, 0, W, HUD);
  ctx.fillStyle = 'rgba(70,90,140,0.12)'; ctx.fillRect(0, HUD, W, 2);
  ctx.restore();
  icon.heart(16, 22, 8); text(String(S.lives), 30, 22, 15, INK, 'left', 800);
  icon.coin(70, 22, 8); text(String(S.gold), 83, 22, 15, INK, 'left', 800);
  text(`${S.si + 1}. ${S.st.name}`, W / 2 + 6, 15, 12, INK, 'center', 800);
  text(`第 ${Math.max(1, S.wave)} / ${S.st.waves.length} 波`, W / 2 + 6, 31, 10, INK2, 'center', 600);
  pill(S.speed === 1 ? '1×' : '2×', W - 92, 9, 44, 26, S.speed === 1 ? PAL.sky : PAL.coral, () => { S.speed = S.speed === 1 ? 2 : 1; }, true, null, 13);
  roundBtn(W - 22, 22, 14, (x, y) => { ctx.fillStyle = INK; ctx.fillRect(x - 5, y - 6, 3.5, 12); ctx.fillRect(x + 1.5, y - 6, 3.5, 12); }, () => { if (S.mode === 'play') S.paused = true; });
  // the nearest serpent's progress toward the heart
  const head = Math.max(0, ...S.chains.map((c) => (c.segs[0] ? c.segs[0].prog : 0)));
  if (S.chains.length) {
    const danger = head > 0.75;
    ctx.save(); ctx.fillStyle = 'rgba(60,60,90,0.18)'; ctx.fillRect(0, HUD + 2, W, 4);
    ctx.fillStyle = danger ? (Math.sin(S.time * 10) > 0 ? '#ff5f7e' : '#ff9e8a') : '#8b63ff'; ctx.fillRect(0, HUD + 2, W * head, 4);
    ctx.restore();
    if (danger) text('魇蛇快到龙心了！', W / 2, HUD + 16, 11, '#ff5f7e', 'center', 800, 'rgba(255,255,255,0.95)');
  }
}

function drawBottom() {
  ctx.save();
  ctx.shadowColor = 'rgba(70,90,140,0.2)'; ctx.shadowBlur = 12;
  ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fillRect(0, PANEL_Y, W, PANEL_H);
  ctx.restore();
  const h = S.hero, d = h.def, cy = PANEL_Y + PANEL_H / 2;
  // hero face
  ctx.save(); ctx.beginPath(); ctx.arc(36, cy, 26, 0, Math.PI * 2); ctx.fillStyle = hexA(d.color, 0.2); ctx.fill(); ctx.clip();
  ctx.drawImage(faceImg(d.id, 52), 10, cy - 26, 52, 52); ctx.restore();
  ctx.save(); ctx.strokeStyle = d.color; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(36, cy, 26, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  chip(`Lv${h.lv}`, 36, cy + 26, d.color, 9, 'center');
  addBtn(8, cy - 30, 58, 60, () => { S.heroInfo = !S.heroInfo; S.build = null; S.selTower = null; });
  // ultimate
  const ux = 106, ready = S.ult >= 1;
  ctx.save();
  if (ready) { ctx.shadowColor = d.color; ctx.shadowBlur = 14 + Math.sin(S.time * 6) * 6; }
  const g = ctx.createLinearGradient(0, cy - 26, 0, cy + 26);
  g.addColorStop(0, ready ? lighten(d.color, 0.4) : '#eef1f7'); g.addColorStop(1, ready ? d.color : '#d5dbe7');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ux, cy, 26, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.save(); ctx.strokeStyle = d.color; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(ux, cy, 29, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * S.ult); ctx.stroke(); ctx.restore();
  if (ready) { text('大招', ux, cy - 6, 14, '#fff', 'center', 800, hexA(d.color, 0.9)); text(d.ult.name, ux, cy + 10, 9, '#fff', 'center', 700, hexA(d.color, 0.9)); }
  else { text('大招', ux, cy - 6, 12, INK2, 'center', 800); text(`${Math.floor(S.ult * 100)}%`, ux, cy + 9, 10, INK3, 'center', 700); }
  if (ready) addBtn(ux - 30, cy - 30, 60, 60, useUlt);
  // wave button
  const total = S.st.waves.length;
  if (canStartWave()) {
    const early = S.wave > 0 && (S.enemies.length || S.chains.length);
    pill(S.wave === 0 ? '开战' : early ? '提前开战' : '下一波', 196, cy - 22, 154, 44, early ? PAL.gold : PAL.coral, startWave, true, `第 ${S.wave + 1} / ${total} 波`);
  } else if (S.mode === 'play') {
    pill('敌人来袭中', 196, cy - 22, 154, 44, PAL.gray, null, false, `第 ${S.wave} / ${total} 波`);
  }
}

function drawWavePreview() {
  if (!canStartWave() || S.build || S.selTower || S.heroInfo) return;
  const groups = S.st.waves[S.wave];
  const y = PANEL_Y - 18;
  let x = 8;
  const items = groups.map((g) => (g[0] === 'chain' ? { chain: true, n: g[1] } : { type: g[0], n: g[1] }));
  const w = 54 + items.reduce((s, it) => s + (it.chain ? 76 : 46), 0);
  card(4, y - 13, Math.min(W - 8, w), 26, 13, 0.85);
  text('下一波', x + 22, y, 10, INK2, 'center', 800); x += 48;
  for (const it of items) {
    if (it.chain) {
      ctx.save(); for (let k = 0; k < 4; k++) { ctx.fillStyle = CHAIN.kinds.n.color; ctx.beginPath(); ctx.arc(x + 4 + k * 6, y, 3.5, 0, Math.PI * 2); ctx.fill(); } ctx.restore();
      text(`魇蛇×${it.n}`, x + 30, y, 10, INK, 'left', 800); x += 76;
    } else {
      const d = ENEMIES[it.type];
      ctx.save(); ctx.translate(x + 7, y + (d.fly ? -1 : 0)); enemyBody(it.type, d.color, 6, S.time); ctx.restore();
      text(`×${it.n}`, x + 16, y, 10, INK, 'left', 800); x += 46;
    }
  }
}

const POP_H = 156;
// An invisible button under a panel so taps on it don't fall through to the field.
const swallow = (x, y, w, h, fn = () => {}) => addBtn(x, y, w, h, fn);
function popY(row, h = POP_H) { return row <= 6 ? PANEL_Y - h - 8 : HUD + 10; }
function statChips(a, def, x, y) {
  const fam = def.family ? FAMILY[def.family] : null;
  let cx = x;
  if (fam) cx += chip(fam.name, cx, y, fam.color, 10) + 5;
  cx += chip(a.dtype === 'phys' ? '物理' : '法术', cx, y, a.dtype === 'phys' ? '#c9872f' : '#8b63ff', 10) + 5;
  return cx + chip(a.air ? '能对空' : '不能对空', cx, y, a.air ? '#ff6fa8' : INK3, 10);
}
// Chips, then two stat lines, then the attack description. `compact` keeps every line short
// so a button can sit on the right.
function statLines(a, def, x, y, w, compact = false, descLines = 2, chips = !compact) {
  if (chips) statChips(a, def, x, y);
  const dmg = a.kind === 'shadow' ? `每秒 ${Math.round(a.dps)}` : `${Math.round(a.dmg)}`;
  const eff = effectsOf(a);
  const effS = `特效：${eff.length ? eff.join('、') : '无'}`;
  if (compact) {
    text(`伤害 ${dmg}  ·  攻速 ${a.rate} 秒`, x, y + 19, 10.5, INK, 'left', 600);
    text(`范围 ${Math.round(a.range)}  ·  ${effS}`, x, y + 35, 10.5, INK, 'left', 600);
    return wrap(def.attack, x, y + 51, w, 10, INK2, 14, 500, descLines);
  }
  text(`伤害 ${dmg}   范围 ${rangeWord(a.range)}（${Math.round(a.range)}）   攻速 ${rateWord(a.rate)}（${a.rate}秒）`, x, y + 20, 10.5, INK, 'left', 600);
  text(effS, x, y + 37, 10.5, INK, 'left', 600);
  return wrap(def.attack, x, y + 54, w, 10.5, INK2, 15, 500, descLines);
}
function drawBuildPop() {
  const b = S.build, y = popY(b.r), list = unlockedTowers();
  card(6, y, W - 12, POP_H, 16, 0.95); swallow(6, y, W - 12, POP_H);
  const cw = 52, gap = 4, x0 = 14;
  list.forEach((def, i) => {
    const x = x0 + i * (cw + gap), sel = b.sel === def, afford = S.gold >= def.cost;
    ctx.save();
    ctx.fillStyle = sel ? hexA(def.color, 0.22) : 'rgba(240,243,250,0.9)'; rrect(x, y + 8, cw, 62, 12); ctx.fill();
    if (sel) { ctx.strokeStyle = def.color; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.restore();
    ctx.save(); if (!afford) ctx.globalAlpha = 0.5; drawTowerArt(def, x + cw / 2, y + 30, 1, -Math.PI / 4, S.time, 0.72); ctx.restore();
    icon.coin(x + 14, y + 60, 4.5); text(String(def.cost), x + 21, y + 60, 10, afford ? INK : '#ff5f7e', 'left', 800);
    addBtn(x, y + 8, cw, 62, () => { if (b.sel === def && afford) build(def, b.c, b.r); else b.sel = def; });
  });
  if (b.sel) {
    const def = b.sel, a = towerAtk({ def, lv: 1, x: 0, y: 0, target: 'first' });
    text(def.name, 16, y + 86, 14, INK, 'left', 800);
    statChips(a, def, 16 + measure(def.name, 14, 800) + 8, y + 86);
    statLines(a, def, 16, y + 86, W - 130, true, 1);
    const ok = S.gold >= def.cost;
    pill('建造', W - 96, y + POP_H - 46, 80, 38, PAL.jade, () => build(def, b.c, b.r), ok, `${def.cost} 金币`);
  } else {
    text('点一座塔看它的属性，再点一次建造', W / 2, y + 108, 11, INK2, 'center', 600);
  }
}
function drawTowerPop() {
  const t = S.selTower, y = popY(t.r), def = t.def, a = towerAtk(t);
  card(6, y, W - 12, POP_H, 16, 0.95, def.color); swallow(6, y, W - 12, POP_H);
  text(`${def.name}  Lv${t.lv}`, 16, y + 18, 14, INK, 'left', 800);
  statLines(a, def, 16, y + 40, W - 44);
  const by = y + POP_H - 46;
  if (t.lv < TOWER_MAX_LV) {
    const c = towerUpCost(def, t.lv);
    pill('升级', 14, by, 104, 38, PAL.gold, () => upgradeTower(t), S.gold >= c, `${c} 金币`);
  } else pill('已满级', 14, by, 104, 38, PAL.gold, null, false);
  const ti = TARGETS.findIndex(([k]) => k === t.target);
  pill(`目标：${TARGETS[ti][1]}`, 124, by, 112, 38, PAL.sky, () => { t.target = TARGETS[(ti + 1) % TARGETS.length][0]; }, true, null, 13);
  pill('出售', 242, by, 104, 38, PAL.coral, () => sellTower(t), true, `+${Math.round(t.spent * 0.6)}`);
}
const HERO_POP_H = 214;
function drawHeroPop() {
  const h = S.hero, d = h.def, PH = HERO_POP_H, y = popY(Math.floor((h.y - FIELD_Y) / CELL), PH), a = heroAtk();
  card(6, y, W - 12, PH, 16, 0.95, d.color); swallow(6, y, W - 12, PH, () => { S.heroInfo = false; });
  ctx.save(); ctx.beginPath(); ctx.arc(36, y + 30, 22, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(faceImg(d.id, 44), 14, y + 8, 44, 44); ctx.restore();
  text(d.name, 66, y + 20, 15, INK, 'left', 800);
  const nw = measure(d.name, 15, 800);
  chip(d.rarity, 72 + nw, y + 20, RARITY[d.rarity].color, 10);
  text(`${d.epithet} · Lv${h.lv} · ${'★'.repeat(h.stars)}`, 66, y + 40, 10, INK2, 'left', 600);
  statLines(a, d, 16, y + 66, W - 40);
  text(`大招「${d.ult.name}」`, 16, y + 156, 11.5, d.color, 'left', 800);
  wrap(d.ult.desc, 16, y + 173, W - 44, 10, INK2, 14, 500, 2);
  text('点场上的她，再点地面，她就会飞过去；也可以直接拖着她走。', W / 2, y + PH - 9, 9.5, INK3, 'center', 600);
}

function drawCutin() {
  const c = S.cutin, d = S.hero.def, t = c.t;
  const k = t < 0.2 ? t / 0.2 : t > 1.0 ? Math.max(0, 1 - (t - 1.0) / 0.25) : 1;
  ctx.save();
  ctx.globalAlpha = k * 0.85;
  const g = ctx.createLinearGradient(0, 220, 0, 420);
  g.addColorStop(0, hexA(d.color, 0)); g.addColorStop(0.5, hexA(d.color, 0.55)); g.addColorStop(1, hexA(d.color, 0));
  ctx.fillStyle = g; ctx.fillRect(0, 220, W, 200);
  ctx.restore();
  const fig = humanFig(d.id, 260);
  ctx.save(); ctx.globalAlpha = k;
  ctx.drawImage(fig.img, -40 + (1 - k) * -60 + t * 20, 170, fig.w, fig.h);
  ctx.restore();
  ctx.save(); ctx.globalAlpha = k;
  title(d.ult.name, W - 20 + (1 - k) * 60, 300, 30, '#fff', hexA(d.color, 0.95), 'right');
  text(d.name, W - 24 + (1 - k) * 60, 332, 13, '#fff', 'right', 800, hexA(d.color, 0.9));
  ctx.restore();
}

function drawTutorial() {
  const line = tutLine();
  if (!line || S.heroInfo || S.cutin) return;
  const d = S.hero.def, y = HUD + 12;
  ctx.save(); ctx.globalAlpha = Math.min(1, S.tut.t * 3); card(8, y, W - 16, 52, 14, 0.95, d.color); ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.arc(32, y + 26, 18, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(faceImg(d.id, 36), 14, y + 8, 36, 36); ctx.restore();
  wrap(line, 58, y + 18, W - 80, 11.5, INK, 17, 600, 2);
}

function drawPause() {
  ctx.save(); ctx.fillStyle = 'rgba(240,244,252,0.7)'; ctx.fillRect(0, 0, W, H); ctx.restore(); swallow(0, 0, W, H);
  card(50, 200, W - 100, 230, 22, 0.97);
  title('暂停', W / 2, 240, 24, INK, 'rgba(255,255,255,0.9)');
  pill('继续', 80, 272, W - 160, 42, PAL.jade, () => { S.paused = false; });
  pill('重新开始', 80, 322, W - 160, 42, PAL.sky, () => S.opts.nav.retry());
  pill('回大本营', 80, 372, W - 160, 42, PAL.slate, () => S.opts.nav.home());
}

function drawResult() {
  const r = S.result;
  ctx.save(); ctx.fillStyle = 'rgba(240,244,252,0.6)'; ctx.fillRect(0, 0, W, H); ctx.restore(); swallow(0, 0, W, H);
  const d = S.hero.def;
  const fig = humanFig(d.id, 250);
  ctx.save(); ctx.globalAlpha = 0.95; ctx.drawImage(fig.img, W / 2 - fig.w / 2, 70, fig.w, fig.h); ctx.restore();
  card(30, 300, W - 60, 250, 24, 0.97, r.win ? '#ffc93c' : '#8d96ad');
  if (r.win) {
    title('守住了！', W / 2, 338, 28, '#fff', 'rgba(230,150,20,0.85)');
    for (let i = 0; i < 3; i++) icon.star(W / 2 - 44 + i * 44, 384 - (i === 1 ? 6 : 0), i === 1 ? 20 : 16, i < r.stars);
    const rw = r.reward;
    text(rw.first ? '首次通关奖励' : '再次通关奖励', W / 2, 424, 11, INK2, 'center', 700);
    icon.gem(W / 2 - 62, 448, 9); text(`+${rw.gem}`, W / 2 - 48, 448, 15, INK, 'left', 800);
    icon.coin(W / 2 + 18, 448, 9); text(`+${rw.coin}`, W / 2 + 32, 448, 15, INK, 'left', 800);
    const hasNext = S.si + 1 < STAGES.length;
    if (hasNext) {
      pill('回大本营', 46, 484, 128, 44, PAL.slate, () => S.opts.nav.home());
      pill('下一关', 186, 484, 128, 44, PAL.coral, () => S.opts.nav.next());
    } else pill('回大本营', 96, 484, 168, 44, PAL.coral, () => S.opts.nav.home());
  } else {
    title('龙心失守', W / 2, 340, 28, '#fff', 'rgba(90,100,140,0.8)');
    wrap(S.reason === 'chain' ? '魇蛇的头碰到了龙心。多打断它的身子，它就会一截截缩回去。' : '漏过去的敌人太多了。试试换个位置造塔，或者把龙派去补漏。', 56, 386, W - 112, 12, INK2, 19, 500, 3);
    pill('回大本营', 46, 484, 128, 44, PAL.slate, () => S.opts.nav.home());
    pill('再试一次', 186, 484, 128, 44, PAL.jade, () => S.opts.nav.retry());
  }
}

function draw() {
  ctx.save();
  if (S.shake > 0) ctx.translate((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
  ctx.drawImage(drawBackground(), 0, 0, W, H);
  if (S.build) {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!canBuild(c, r)) continue;
      ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.28)'; rrect(c * CELL + 4, FIELD_Y + r * CELL + 4, CELL - 8, CELL - 8, 8); ctx.fill(); ctx.restore();
    }
    const [x, y] = cellCenter(S.build.c, S.build.r);
    if (S.build.sel) {
      rangeRing(x, y, towerStat(S.build.sel, 1, 'range'), S.build.sel.color, S.gold >= S.build.sel.cost);
      ctx.save(); ctx.globalAlpha = 0.6; drawTowerArt(S.build.sel, x, y, 1, -Math.PI / 2, S.time); ctx.restore();
    }
    ctx.save(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.setLineDash([5, 4]); rrect(S.build.c * CELL + 3, FIELD_Y + S.build.r * CELL + 3, CELL - 6, CELL - 6, 8); ctx.stroke(); ctx.restore();
  }
  if (S.selTower) rangeRing(S.selTower.x, S.selTower.y, towerAtk(S.selTower).range, S.selTower.def.color);
  if (S.heroSel || S.heroInfo) rangeRing(S.hero.x, S.hero.y, heroAtk().range, S.hero.def.color);
  drawHeart();
  for (const ch of S.chains) drawChain(ch);
  const things = [
    ...S.towers.map((t) => ({ y: t.y, f: () => drawTower(t) })),
    ...S.enemies.filter((e) => !e.seg).map((e) => ({ y: e.y + (e.fly ? 1000 : 0), f: () => drawWalker(e) })),
    { y: S.hero.y + 2000, f: drawHero },
  ];
  things.sort((a, b) => a.y - b.y).forEach((o) => o.f());
  drawFx();
  if (S.drag && S.drag.hero && S.drag.moved) {
    const [x, y] = clampField(S.drag.x, S.drag.y);
    ctx.save(); ctx.strokeStyle = hexA(S.hero.def.color, 0.9); ctx.setLineDash([4, 4]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(S.hero.x, S.hero.y); ctx.lineTo(x, y); ctx.stroke(); ctx.restore();
    rangeRing(x, y, heroAtk().range, S.hero.def.color);
  }
  if (S.freezeT > 0) { ctx.save(); ctx.globalAlpha = Math.min(0.25, S.freezeT * 0.1); ctx.fillStyle = '#bfe8ff'; ctx.fillRect(0, FIELD_Y, W, FIELD_H); ctx.restore(); }
  ctx.restore();
  drawHud();
  drawBottom();
  drawWavePreview();
  if (S.build) drawBuildPop();
  else if (S.selTower) drawTowerPop();
  else if (S.heroInfo) drawHeroPop();
  if (S.tut) drawTutorial();
  if (S.heroSel && !S.heroInfo) text('点地面，她就会飞过去', W / 2, PANEL_Y - 14, 11, S.hero.def.color, 'center', 800, 'rgba(255,255,255,0.95)');
  if (S.cutin) drawCutin();
  if (S.paused) drawPause();
  if (S.result) drawResult();
}

function frame(dt) {
  update(dt);
  draw();
}

// Hooks for headless checks.
export const testHooks = {
  get S() { return S; }, startWave, build, upgradeTower, sellTower, useUlt, sendHero, unlockedTowers, canBuild,
  cellCenter, towerUpCost,
};
