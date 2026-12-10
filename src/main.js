// Entry: loading screen, title, and switching between the base camp and battles.
import { W, H, ctx, view, input, resize, bindInput, loadArt, drawSky, title, text, card, pill, PAL, humanFig, hexA, rrect, sparkle, INK2 } from './core.js';
import { HEROES, HERO, STARTER } from './data.js';
import { P, save, recordClear } from './save.js';
import { createBattle, testHooks } from './battle.js';
import { createHub } from './hub.js';

let mode = 'loading', loadP = 0, loadErr = null, time = 0, last = performance.now(), cur = null;
const TIPS = [
  '物理伤害怕重甲，法术伤害怕魔抗，两种塔都要有。',
  '夜蝠从天上直线飞来，只有能对空的塔和龙打得到它。',
  '魇蛇是一整条连着的，打断它中间，前面那段会缩回去。',
  '你的龙可以飞到任何地方，哪里漏怪就把她派过去。',
];

function toHub(screen = 'home', arg = null) {
  cur = createHub({ battle: startBattle }, screen, arg);
  input.scene = cur; mode = 'hub';
}
function startBattle(si, heroId) {
  const h = P.heroes[heroId];
  P.last = heroId; save();
  cur = createBattle({
    stage: si, hero: heroId, lv: h.lv, stars: h.stars, tutorial: si === 0 && !P.tutorial,
    nav: {
      finish: (win, stars) => recordClear(si, stars),
      home: () => toHub('home'),
      retry: () => startBattle(si, heroId),
      next: () => toHub('pick', si + 1),
    },
  });
  input.scene = cur; mode = 'battle';
}

function drawLoading() {
  drawSky(time);
  title('龙心守卫', W / 2, 236, 46, '#fff', 'rgba(255,111,168,0.6)');
  text('和巨龙一起，守住龙心', W / 2, 286, 15, '#5c6782', 'center', 700, 'rgba(255,255,255,0.9)');
  const bw = 200, bx = W / 2 - bw / 2, by = 452;
  ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.65)'; rrect(bx, by, bw, 8, 4); ctx.fill();
  const g = ctx.createLinearGradient(bx, 0, bx + bw, 0); g.addColorStop(0, '#ffd36b'); g.addColorStop(1, '#ff8fb5');
  ctx.fillStyle = g; rrect(bx, by, Math.max(8, bw * loadP), 8, 4); ctx.fill(); ctx.restore();
  sparkle(bx + Math.max(8, bw * loadP), by + 4, 6, '#fff', 0.9);
  text(loadErr ? '载入失败：' + loadErr : `正在描绘巨龙  ${Math.round(loadP * 100)}%`, W / 2, by + 28, 12, '#5c6782', 'center', 600);
  text(TIPS[Math.floor(time / 3.5) % TIPS.length], W / 2, 600, 11, '#7a849c', 'center', 500);
}
function drawTitle() {
  drawSky(time);
  const h = HERO[P.main] || HERO[STARTER];
  const g = ctx.createRadialGradient(W / 2, 330, 10, W / 2, 330, 180);
  g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(W / 2, 330, 180, 0, Math.PI * 2); ctx.fill();
  const f = humanFig(h.id, 380);
  ctx.drawImage(f.img, W / 2 - f.w / 2, 150 + Math.sin(time * 1.6) * 3, f.w, f.h);
  title('龙心守卫', W / 2, 92, 44, '#fff', 'rgba(255,111,168,0.6)');
  text('和巨龙一起，守住龙心', W / 2, 136, 14, '#5c6782', 'center', 700, 'rgba(255,255,255,0.95)');
  pill(P.tutorial ? '进入大本营' : '开始守卫', W / 2 - 100, 540, 200, 56, PAL.coral, () => {
    if (P.tutorial) toHub('home');
    else startBattle(0, P.heroes[STARTER] ? STARTER : Object.keys(P.heroes)[0]);
  }, true, P.tutorial ? null : '第一关会带你熟悉玩法', 20);
  text('角色立绘来自《龙心之火》', W / 2, 620, 10, '#7a849c', 'center', 500);
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
  input.buttons = [];
  ctx.setTransform(view.RES, 0, 0, view.RES, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  if (mode === 'loading') drawLoading();
  else if (mode === 'title') drawTitle();
  else cur.frame(dt);
  requestAnimationFrame(frame);
}

resize();
window.addEventListener('resize', resize);
bindInput();
requestAnimationFrame(frame);
loadArt(HEROES.map((h) => h.id), (p) => (loadP = p))
  .then(() => { mode = 'title'; window.__loaded = true; })
  .catch((e) => { loadErr = e.message; console.error(e); });

// Hooks for headless checks.
window.__TD__ = {
  get mode() { return mode; }, get P() { return P; }, battle: testHooks, toHub, startBattle,
  setTime: (t) => { time = t; },
};
