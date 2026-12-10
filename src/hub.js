// The base camp: home, stage map, hero roster and detail, hero pick, and summons.
import {
  W, H, ctx, addBtn, text, title, wrap, card, pill, roundBtn, chip, icon, sparkle, hexA, rrect, PAL,
  INK, INK2, INK3, humanFig, dragonFig, faceImg, measure, drawSky,
} from './core.js';
import { HEROES, HERO, RARITY, STAGES, TOWERS, ENEMIES, CHAIN, GACHA, HERO_MAX_LV, heroUpCost, heroMul } from './data.js';
import { P, save, owned, unlockedStages, totalStars, upgradeHero, summon } from './save.js';
import { drawTowerArt, enemyBody } from './battle.js';

let H_ = null; // hub state
let time = 0;

// nav: { battle(stageIndex, heroId) }
export function createHub(nav, screen = 'home', arg = null) {
  H_ = { nav, screen: 'home', stage: unlockedStages() - 1, pick: P.last, view: P.main, form: 'human', reveal: null, toast: null };
  go(screen, arg);
  return { frame };
}
function go(screen, arg = null) {
  H_.screen = screen;
  if (screen === 'stages' && arg !== null) H_.stage = Math.min(arg, unlockedStages() - 1);
  if (screen === 'pick') { if (arg !== null) H_.stage = Math.min(arg, unlockedStages() - 1); if (!owned(H_.pick)) H_.pick = P.main; }
  if (screen === 'hero' && arg) { H_.view = arg; H_.form = 'human'; }
}
function toast(s) { H_.toast = { s, t: 0 }; }

function frame(dt) {
  time += dt;
  drawSky(time);
  ({ home, stages, pick, heroes, hero, gacha })[H_.screen]();
  if (H_.reveal) drawReveal(dt);
  if (H_.toast) {
    H_.toast.t += dt;
    const a = Math.min(1, (2 - H_.toast.t) * 3);
    if (a <= 0) H_.toast = null;
    else { ctx.save(); ctx.globalAlpha = a; const w = measure(H_.toast.s, 12, 700) + 32; card(W / 2 - w / 2, 92, w, 32, 16, 0.96); text(H_.toast.s, W / 2, 108, 12, INK, 'center', 700); ctx.restore(); }
  }
}

// ---- Shared pieces ---------------------------------------------------------------------------
function resources() {
  const pillR = (x, draw, v) => {
    card(x, 14, 82, 28, 14, 0.88);
    draw(x + 15, 28); text(String(v), x + 28, 28.5, 13, INK, 'left', 800);
  };
  pillR(W - 178, (x, y) => icon.gem(x, y, 8), P.gem);
  pillR(W - 90, (x, y) => icon.coin(x, y, 8), P.coin);
}
function topBar(label) {
  roundBtn(26, 28, 16, (x, y, r) => icon.back(x, y, r), () => go('home'));
  title(label, 50, 28, 18, '#fff', 'rgba(70,90,150,0.45)', 'left');
  resources();
}
function heroCard(h, x, y, w, hgt, sel, fn, dim = false) {
  const rar = RARITY[h.rarity];
  ctx.save();
  ctx.shadowColor = sel ? hexA(h.color, 0.6) : 'rgba(70,90,140,0.22)'; ctx.shadowBlur = sel ? 16 : 10; ctx.shadowOffsetY = 3;
  const g = ctx.createLinearGradient(0, y, 0, y + hgt);
  g.addColorStop(0, dim ? '#eef1f6' : '#ffffff'); g.addColorStop(1, dim ? '#dfe4ee' : hexA(h.color, 0.3));
  ctx.fillStyle = g; rrect(x, y, w, hgt, 14); ctx.fill();
  ctx.restore();
  ctx.save(); rrect(x, y, w, hgt, 14); ctx.clip();
  const fig = humanFig(h.id, hgt * 1.55);
  ctx.globalAlpha = dim ? 0.28 : 1;
  ctx.drawImage(fig.img, x + w / 2 - fig.w / 2, y + 4, fig.w, fig.h);
  ctx.globalAlpha = 1;
  const fade = ctx.createLinearGradient(0, y + hgt - 44, 0, y + hgt);
  fade.addColorStop(0, 'rgba(255,255,255,0)'); fade.addColorStop(1, 'rgba(255,255,255,0.95)');
  ctx.fillStyle = fade; ctx.fillRect(x, y + hgt - 44, w, 44);
  ctx.restore();
  if (sel) { ctx.save(); ctx.strokeStyle = h.color; ctx.lineWidth = 3; rrect(x, y, w, hgt, 14); ctx.stroke(); ctx.restore(); }
  chip(rar.label, x + 6, y + 13, rar.color, 9);
  text(h.name, x + w / 2, y + hgt - 24, 13, dim ? INK3 : INK, 'center', 800);
  const p = P.heroes[h.id];
  if (p) {
    text(`Lv${p.lv}`, x + 8, y + hgt - 9, 10, INK2, 'left', 700);
    for (let i = 0; i < p.stars; i++) icon.star(x + w - 10 - i * 9, y + hgt - 9, 4);
  } else text('未获得', x + w / 2, y + hgt - 9, 10, INK3, 'center', 600);
  if (fn) addBtn(x, y, w, hgt, fn);
}
function heroStats(h, lv, stars, x, y, w) {
  const m = heroMul(lv, stars);
  let cx = x;
  cx += chip(h.element, cx, y, h.color, 10) + 5;
  cx += chip(h.dtype === 'phys' ? '物理' : '法术', cx, y, h.dtype === 'phys' ? '#c9872f' : '#8b63ff', 10) + 5;
  chip(h.air ? '能对空' : '不能对空', cx, y, h.air ? '#ff6fa8' : INK3, 10);
  const dmg = h.kind === 'shadow' ? `每秒 ${Math.round(h.dps * m)}` : `${Math.round(h.dmg * m)}`;
  text(`伤害 ${dmg}   范围 ${Math.round(h.range)}   攻速 ${h.rate} 秒`, x, y + 20, 11, INK, 'left', 600);
  wrap(h.attack, x, y + 38, w, 11, INK2, 16, 500, 2);
  text(`大招「${h.ult.name}」`, x, y + 62, 12, h.color, 'left', 800);
  wrap(h.ult.desc, x, y + 80, w, 11, INK2, 16, 500, 3);
}

// ---- Home ------------------------------------------------------------------------------------
function home() {
  const h = HERO[P.main];
  // halo and the hub dragon girl
  const hx = W / 2, hy = 300;
  const g = ctx.createRadialGradient(hx, hy, 10, hx, hy, 190);
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.5, hexA(h.color, 0.18)); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(hx, hy, 190, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 6; i++) { const a = time * 0.5 + i; sparkle(hx + Math.cos(a) * 140, hy + Math.sin(a * 1.3) * 120, 3 + (i % 3), '#fff', 0.5 + 0.5 * Math.sin(time * 2 + i)); }
  const fig = humanFig(h.id, 400);
  const bob = Math.sin(time * 1.6) * 3;
  ctx.drawImage(fig.img, hx - fig.w / 2, 96 + bob, fig.w, fig.h);
  addBtn(hx - 90, 120, 180, 340, () => go('hero', h.id));
  // header
  card(12, 12, 118, 34, 17, 0.88);
  title('龙心守卫', 71, 29, 16, '#fff', 'rgba(255,111,168,0.7)');
  resources();
  // name plate
  card(W / 2 - 110, 452, 220, 50, 18, 0.93, h.color);
  text(h.name, W / 2, 469, 16, INK, 'center', 800);
  text(h.epithet, W / 2, 488, 10.5, INK2, 'center', 600);
  // nav
  const n = unlockedStages();
  pill('英雄', 14, 548, 96, 56, PAL.sky, () => go('heroes'), true, `${Object.keys(P.heroes).length} / ${HEROES.length}`, 17);
  pill('出征', 120, 538, 120, 72, PAL.coral, () => go('stages'), true, `第 ${n} 关 · ${STAGES[n - 1].name}`, 22);
  pill('召唤', 250, 548, 96, 56, PAL.violet, () => go('gacha'), true, `龙晶 ${P.gem}`, 17);
  if (P.gem >= GACHA.one) { ctx.save(); ctx.fillStyle = '#ff4d6d'; ctx.beginPath(); ctx.arc(338, 552, 6, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
  text(`共 ${totalStars()} 颗星`, W / 2, 624, 10, INK2, 'center', 600);
}

// ---- Stage map -------------------------------------------------------------------------------
const NODE = [[64, 120], [180, 120], [296, 120], [296, 236], [180, 236], [64, 236], [64, 352], [180, 352], [296, 352]];
function stages() {
  topBar('出征');
  card(12, 60, W - 24, 360, 22, 0.82);
  const open = unlockedStages();
  ctx.save(); ctx.strokeStyle = 'rgba(200,160,100,0.55)'; ctx.lineWidth = 5; ctx.setLineDash([2, 9]); ctx.lineCap = 'round';
  ctx.beginPath(); NODE.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.restore();
  STAGES.forEach((st, i) => {
    const [x, y] = NODE[i], locked = i >= open, cleared = P.cleared[i], sel = H_.stage === i;
    ctx.save();
    if (sel) { ctx.shadowColor = '#ff6a5b'; ctx.shadowBlur = 16 + Math.sin(time * 5) * 5; }
    const g = ctx.createLinearGradient(0, y - 24, 0, y + 24);
    const col = locked ? PAL.gray : cleared ? PAL.gold : PAL.coral;
    g.addColorStop(0, col[0]); g.addColorStop(1, col[1]);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 24, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.ellipse(x, y - 10, 15, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    if (locked) { ctx.save(); ctx.fillStyle = '#fff'; rrect(x - 7, y - 3, 14, 11, 2); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y - 4, 5, Math.PI, 0); ctx.stroke(); ctx.restore(); }
    else text(String(i + 1), x, y + 1, 18, '#fff', 'center', 800, 'rgba(0,0,0,0.25)');
    for (let k = 0; k < 3; k++) icon.star(x - 13 + k * 13, y + 32, 5.5, cleared > k);
    text(st.name, x, y + 48, 10.5, locked ? INK3 : INK, 'center', 700);
    if (!locked) addBtn(x - 34, y - 30, 68, 84, () => { H_.stage = i; });
  });
  // selected stage
  const i = H_.stage, st = STAGES[i], y0 = 430;
  card(12, y0, W - 24, 200, 22, 0.95);
  text(`第 ${i + 1} 关 · ${st.name}`, 26, y0 + 22, 15, INK, 'left', 800);
  const nt = TOWERS.find((t) => t.unlock === i + 1);
  wrap(st.intro, 26, y0 + 46, W - 52, 11, INK2, 16, 500, 2);
  // enemies in this stage
  const kinds = new Set(); let chain = false;
  for (const w of st.waves) for (const g of w) (g[0] === 'chain' ? (chain = true) : kinds.add(g[0]));
  let x = 26; const ey = y0 + 90;
  text('敌人', x, ey, 10, INK3, 'left', 700); x += 30;
  for (const k of kinds) {
    const d = ENEMIES[k];
    ctx.save(); ctx.translate(x + 7, ey); enemyBody(k, d.color, 7, time); ctx.restore();
    text(d.trait, x + 17, ey, 9.5, INK2, 'left', 600); x += 22 + measure(d.trait, 9.5) + 6;
  }
  if (chain) { ctx.save(); for (let k = 0; k < 3; k++) { ctx.fillStyle = CHAIN.kinds.n.color; ctx.beginPath(); ctx.arc(x + 4 + k * 6, ey, 3.5, 0, Math.PI * 2); ctx.fill(); } ctx.restore(); text('魇蛇', x + 20, ey, 9.5, INK2, 'left', 600); }
  if (nt) {
    drawTowerArt(nt, 40, y0 + 120, 1, -Math.PI / 4, time, 0.6);
    text(`解锁新防御塔：${nt.name}`, 58, y0 + 124, 11, nt.color, 'left', 800);
  }
  const first = !P.cleared[i];
  text(first ? '首通奖励' : '再次通关', W - 150, y0 + 124, 10, INK3, 'left', 700);
  const rg = first ? st.reward.gem : 20, rc = first ? st.reward.coin : Math.round(st.reward.coin * 0.3);
  icon.gem(W - 96, y0 + 124, 6); text(String(rg), W - 87, y0 + 124, 11, INK, 'left', 800);
  icon.coin(W - 54, y0 + 124, 6); text(String(rc), W - 45, y0 + 124, 11, INK, 'left', 800);
  pill('选择出战的龙', 60, y0 + 146, W - 120, 44, PAL.coral, () => go('pick', i), true, null, 16);
}

// ---- Pick a hero for the stage ---------------------------------------------------------------
function pick() {
  topBar('选择出战的龙');
  const list = HEROES.filter((h) => owned(h.id));
  const cw = 104, ch = 136;
  list.forEach((h, k) => {
    const x = 18 + (k % 3) * (cw + 7), y = 62 + Math.floor(k / 3) * (ch + 8);
    heroCard(h, x, y, cw, ch, H_.pick === h.id, () => { H_.pick = h.id; });
  });
  const h = HERO[H_.pick], p = P.heroes[h.id], y0 = 356;
  card(12, y0, W - 24, 196, 22, 0.95, h.color);
  text(`${h.name}  Lv${p.lv}`, 26, y0 + 22, 15, INK, 'left', 800);
  for (let i = 0; i < p.stars; i++) icon.star(W - 34 - i * 13, y0 + 22, 6);
  heroStats(h, p.lv, p.stars, 26, y0 + 48, W - 52);
  pill(`出征 · 第 ${H_.stage + 1} 关`, 50, 566, W - 100, 50, PAL.coral, () => { P.last = h.id; save(); H_.nav.battle(H_.stage, h.id); }, true, null, 18);
}

// ---- Roster ----------------------------------------------------------------------------------
function heroes() {
  topBar('英雄');
  const cw = 104, ch = 150;
  HEROES.forEach((h, k) => {
    const x = 18 + (k % 3) * (cw + 7), y = 64 + Math.floor(k / 3) * (ch + 10);
    heroCard(h, x, y, cw, ch, P.main === h.id, () => go('hero', h.id), !owned(h.id));
  });
  card(12, 400, W - 24, 120, 20, 0.85);
  wrap('点一位英雄看她的属性和大招，可以用金币升级。召唤到已有的英雄会给她加一颗星，星越多越强。', 28, 426, W - 56, 11.5, INK2, 18, 500, 4);
  pill('去召唤', 90, 548, W - 180, 48, PAL.violet, () => go('gacha'), true, null, 17);
}

function hero() {
  const h = HERO[H_.view], p = P.heroes[h.id];
  topBar(h.name);
  // form toggle
  const tab = (label, form, x) => {
    const on = H_.form === form;
    pill(label, x, 56, 76, 30, on ? [hexA(h.color, 1), h.color] : PAL.gray, () => { H_.form = form; }, true, null, 13);
  };
  tab('人形', 'human', W / 2 - 80); tab('龙形', 'dragon', W / 2 + 4);
  const g = ctx.createRadialGradient(W / 2, 250, 10, W / 2, 250, 170);
  g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 80, W, 340);
  ctx.save(); if (!p) ctx.globalAlpha = 0.4;
  if (H_.form === 'human') { const f = humanFig(h.id, 300); ctx.drawImage(f.img, W / 2 - f.w / 2, 94 + Math.sin(time * 1.6) * 2, f.w, f.h); }
  else { const f = dragonFig(h.id, 320); ctx.save(); ctx.translate(W / 2, 250 + f.h / 2 + Math.sin(time * 2) * 4); ctx.scale(h.faces === 'R' ? 1 : -1, 1); ctx.drawImage(f.img, -f.w / 2, -f.h, f.w, f.h); ctx.restore(); }
  ctx.restore();
  addBtn(40, 100, W - 80, 290, () => { H_.form = H_.form === 'human' ? 'dragon' : 'human'; });
  const y0 = 392;
  card(12, y0, W - 24, 236, 22, 0.95, h.color);
  const rar = RARITY[h.rarity];
  text(h.name, 26, y0 + 22, 16, INK, 'left', 800);
  chip(rar.label, 32 + measure(h.name, 16, 800), y0 + 22, rar.color, 10);
  text(h.epithet, 26, y0 + 42, 10.5, INK2, 'left', 600);
  if (p) {
    text(`Lv ${p.lv} / ${HERO_MAX_LV}`, W - 26, y0 + 22, 12, INK, 'right', 800);
    for (let i = 0; i < 5; i++) icon.star(W - 30 - i * 12, y0 + 42, 5, i < p.stars);
  }
  heroStats(h, p ? p.lv : 1, p ? p.stars : 1, 26, y0 + 66, W - 52);
  if (!p) { text('还没有遇到她，可以在召唤里结下龙契。', W / 2, y0 + 212, 11.5, INK3, 'center', 600); return; }
  const by = y0 + 190;
  if (p.lv < HERO_MAX_LV) {
    const c = heroUpCost(p.lv);
    pill('升级', 26, by, 150, 38, PAL.gold, () => { if (upgradeHero(h.id)) toast(`${h.name} 升到了 Lv${p.lv}`); }, P.coin >= c, `${c} 金币`);
  } else pill('已满级', 26, by, 150, 38, PAL.gold, null, false);
  if (P.main !== h.id) pill('设为看板', 186, by, 148, 38, PAL.sky, () => { P.main = h.id; save(); toast(`${h.name} 会在大本营等你`); }, true, null, 14);
  else pill('看板中', 186, by, 148, 38, PAL.sky, null, false, null, 14);
}

// ---- Summon ----------------------------------------------------------------------------------
function gacha() {
  topBar('龙契召唤');
  // banner with the three SSR dragons
  const bx = 12, by = 60, bw = W - 24, bh = 300;
  ctx.save();
  ctx.shadowColor = 'rgba(120,80,200,0.3)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
  const g = ctx.createLinearGradient(0, by, 0, by + bh);
  g.addColorStop(0, '#fbe8ff'); g.addColorStop(0.6, '#e4ddff'); g.addColorStop(1, '#ffe6cf');
  ctx.fillStyle = g; rrect(bx, by, bw, bh, 22); ctx.fill();
  ctx.restore();
  ctx.save(); rrect(bx, by, bw, bh, 22); ctx.clip();
  const ssr = HEROES.filter((h) => h.rarity === 'SSR');
  ssr.forEach((h, i) => {
    const f = humanFig(h.id, 300), x = bx + bw * (0.22 + i * 0.28) - f.w / 2;
    ctx.globalAlpha = i === 1 ? 1 : 0.92;
    ctx.drawImage(f.img, x, by + 30 + (i === 1 ? -8 : 10), f.w, f.h);
  });
  ctx.globalAlpha = 1;
  const fade = ctx.createLinearGradient(0, by + bh - 90, 0, by + bh);
  fade.addColorStop(0, 'rgba(255,255,255,0)'); fade.addColorStop(1, 'rgba(255,255,255,0.95)');
  ctx.fillStyle = fade; ctx.fillRect(bx, by + bh - 90, bw, 90);
  ctx.restore();
  for (let i = 0; i < 5; i++) sparkle(bx + 30 + i * 70, by + 30 + (i % 2) * 40, 4, '#fff', 0.5 + 0.5 * Math.sin(time * 3 + i));
  title('龙契召唤', W / 2, by + bh - 42, 26, '#fff', 'rgba(139,99,255,0.75)');
  text(`SSR ${ssr.map((h) => h.name).join('、')}`, W / 2, by + bh - 16, 11, '#ff8a3d', 'center', 800);
  // rates and buttons
  card(12, 372, W - 24, 106, 20, 0.92);
  text(`SSR ${GACHA.rates.SSR * 100}%   SR ${GACHA.rates.SR * 100}%   金币袋 ${Math.round((1 - GACHA.rates.SSR - GACHA.rates.SR) * 100)}%`, W / 2, 394, 11.5, INK, 'center', 700);
  text(`${GACHA.pity} 抽之内必出 SSR，现在还差 ${GACHA.pity - P.pity} 抽`, W / 2, 414, 11, INK2, 'center', 600);
  text('十连至少有一位 SR 或更高的龙。龙晶只能通关获得，不花真钱。', W / 2, 434, 10, INK3, 'center', 500);
  text('已有的龙再抽到会加一颗星，五星后换成金币。', W / 2, 454, 10, INK3, 'center', 500);
  pill('召唤一次', 22, 494, 152, 56, PAL.sky, () => doSummon(1), P.gem >= GACHA.one, `${GACHA.one} 龙晶`, 16);
  pill('召唤十次', 186, 494, 152, 56, PAL.violet, () => doSummon(10), P.gem >= GACHA.ten, `${GACHA.ten} 龙晶`, 16);
  if (P.gem < GACHA.one) text('龙晶不够了，去出征赢一些回来吧。', W / 2, 572, 11, INK2, 'center', 600);
}
function doSummon(n) {
  const res = summon(n);
  if (!res) return;
  H_.reveal = { res, t: 0, shown: 0 };
}
function drawReveal(dt) {
  const R = H_.reveal;
  R.t += dt;
  const n = R.res.length, step = n === 1 ? 0.6 : 0.28;
  R.shown = Math.min(n, Math.floor(R.t / step) + 1);
  ctx.save(); ctx.fillStyle = 'rgba(250,246,255,0.9)'; ctx.fillRect(0, 0, W, H); ctx.restore();
  addBtn(0, 0, W, H, () => { if (R.shown < n) R.t = n * step; });
  const best = R.res.some((r) => r.rar === 'SSR') ? 'SSR' : R.res.some((r) => r.rar === 'SR') ? 'SR' : 'R';
  const glow = RARITY[best].glow;
  const g = ctx.createRadialGradient(W / 2, 300, 10, W / 2, 300, 300);
  g.addColorStop(0, hexA(glow, 0.55)); g.addColorStop(1, hexA(glow, 0));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 12; i++) { const a = time * 0.4 + i * 0.52; sparkle(W / 2 + Math.cos(a) * 160, 300 + Math.sin(a) * 220, 3 + (i % 3), glow, 0.7); }
  title(n === 1 ? '召唤结果' : '十连召唤', W / 2, 60, 22, '#fff', 'rgba(139,99,255,0.7)');
  const cardAt = (r, x, y, w, h, k) => {
    const shown = k < R.shown, age = R.t - k * step, flip = Math.min(1, Math.max(0, age / 0.25));
    ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.scale(shown ? Math.max(0.05, flip) : 1, 1); ctx.translate(-w / 2, -h / 2);
    const rar = RARITY[r.rar];
    ctx.shadowColor = hexA(rar.glow, 0.9); ctx.shadowBlur = shown ? 16 : 6;
    const cg = ctx.createLinearGradient(0, 0, 0, h);
    if (!shown) { cg.addColorStop(0, '#c3a6ff'); cg.addColorStop(1, '#8b63ff'); }
    else { cg.addColorStop(0, '#ffffff'); cg.addColorStop(1, hexA(rar.glow, 0.6)); }
    ctx.fillStyle = cg; rrect(0, 0, w, h, 12); ctx.fill(); ctx.shadowBlur = 0;
    if (!shown) { sparkle(w / 2, h / 2, w * 0.18, '#fff', 0.9); ctx.restore(); return; }
    ctx.save(); rrect(0, 0, w, h, 12); ctx.clip();
    if (r.id) {
      const hh = HERO[r.id];
      if (n === 1) { const f = humanFig(r.id, h * 1.05); ctx.drawImage(f.img, w / 2 - f.w / 2, 8, f.w, f.h); }
      else { const s = w - 8; ctx.drawImage(faceImg(r.id, s), 4, 6, s, s); }
      const fd = ctx.createLinearGradient(0, h - 40, 0, h); fd.addColorStop(0, 'rgba(255,255,255,0)'); fd.addColorStop(1, 'rgba(255,255,255,0.95)');
      ctx.fillStyle = fd; ctx.fillRect(0, h - 40, w, 40);
      ctx.restore();
      text(hh.name, w / 2, h - (n === 1 ? 34 : 20), n === 1 ? 18 : 11, INK, 'center', 800);
      const note = r.isNew ? '新英雄！' : r.star ? `${r.star} 星` : `+${r.coin} 金币`;
      text(note, w / 2, h - (n === 1 ? 14 : 8), n === 1 ? 12 : 9, r.isNew ? '#ff6a5b' : INK2, 'center', 800);
    } else {
      ctx.restore();
      icon.coin(w / 2, h / 2 - 6, w * 0.18);
      text(`+${r.coin}`, w / 2, h - (n === 1 ? 24 : 10), n === 1 ? 16 : 10, INK, 'center', 800);
    }
    chip(rar.label, 5, 11, rar.color, n === 1 ? 11 : 8);
    ctx.restore();
  };
  if (n === 1) cardAt(R.res[0], W / 2 - 100, 110, 200, 300, 0);
  else R.res.forEach((r, k) => cardAt(r, 14 + (k % 5) * 67, 120 + Math.floor(k / 5) * 140, 62, 128, k));
  if (R.shown >= n && R.t > n * step + 0.3) pill('好的', W / 2 - 80, 540, 160, 48, PAL.violet, () => { H_.reveal = null; }, true, null, 17);
}
