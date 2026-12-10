// The player's profile, kept in localStorage. Every field has a default so old saves keep loading.
import { store } from './core.js';
import { HERO, HEROES, STARTER, GACHA, HERO_MAX_STARS, STAGES, heroUpCost, HERO_MAX_LV } from './data.js';

const KEY = 'dragontd.profile';
const fresh = () => ({
  v: 1, gem: 0, coin: 0,
  heroes: { [STARTER]: { lv: 1, stars: 1 } },
  cleared: {},        // stage index -> best stars (1-3)
  pity: 0, pulls: 0,
  main: STARTER,      // the dragon shown in the hub
  last: STARTER,      // the dragon last taken into battle
  tutorial: false,    // true once stage 1 has been cleared
});

export let P = load();
function load() {
  let p = null;
  try { p = JSON.parse(store.get(KEY) || 'null'); } catch { p = null; }
  const base = fresh();
  if (!p || typeof p !== 'object') return base;
  const out = { ...base, ...p };
  out.heroes = {};
  for (const [id, h] of Object.entries(p.heroes || base.heroes)) if (HERO[id]) out.heroes[id] = { lv: h.lv || 1, stars: h.stars || 1 };
  if (!Object.keys(out.heroes).length) out.heroes = base.heroes;
  if (!out.heroes[out.main]) out.main = Object.keys(out.heroes)[0];
  if (!out.heroes[out.last]) out.last = out.main;
  out.cleared = { ...(p.cleared || {}) };
  return out;
}
export function save() { store.set(KEY, JSON.stringify(P)); }
export function resetProfile() { P = fresh(); save(); }

export const owned = (id) => !!P.heroes[id];
export const unlockedStages = () => Math.min(STAGES.length, Object.keys(P.cleared).length + 1);
export const totalStars = () => Object.values(P.cleared).reduce((a, b) => a + b, 0);

export function upgradeHero(id) {
  const h = P.heroes[id];
  if (!h || h.lv >= HERO_MAX_LV) return false;
  const c = heroUpCost(h.lv);
  if (P.coin < c) return false;
  P.coin -= c; h.lv++; save();
  return true;
}

// Stage results: first clears pay the full reward, replays a small one.
export function recordClear(index, stars) {
  const st = STAGES[index], first = !P.cleared[index];
  const r = first ? st.reward : { gem: 20, coin: Math.round(st.reward.coin * 0.3) };
  P.gem += r.gem; P.coin += r.coin;
  P.cleared[index] = Math.max(P.cleared[index] || 0, stars);
  if (index === 0) P.tutorial = true;
  save();
  return { ...r, first };
}

// One summon. Rates and pity live in data.js.
function rollOne(forceSR) {
  P.pity++; P.pulls++;
  let rar;
  const r = Math.random();
  if (P.pity >= GACHA.pity || r < GACHA.rates.SSR) rar = 'SSR';
  else if (forceSR || r < GACHA.rates.SSR + GACHA.rates.SR) rar = 'SR';
  else rar = 'R';
  if (rar === 'SSR') P.pity = 0;
  if (rar === 'R') { P.coin += GACHA.pouch; return { rar, coin: GACHA.pouch }; }
  const pool = HEROES.filter((h) => h.rarity === rar);
  const h = pool[Math.floor(Math.random() * pool.length)];
  const cur = P.heroes[h.id];
  if (!cur) { P.heroes[h.id] = { lv: 1, stars: 1 }; return { rar, id: h.id, isNew: true }; }
  if (cur.stars < HERO_MAX_STARS) { cur.stars++; return { rar, id: h.id, star: cur.stars }; }
  P.coin += GACHA.dupCoins;
  return { rar, id: h.id, coin: GACHA.dupCoins };
}
export function summon(n) {
  const cost = n === 10 ? GACHA.ten : GACHA.one * n;
  if (P.gem < cost) return null;
  P.gem -= cost;
  const out = [];
  for (let i = 0; i < n; i++) out.push(rollOne(false));
  // A ten-pull always holds at least one SR or better.
  if (n === 10 && out.every((o) => o.rar === 'R')) {
    P.coin -= GACHA.pouch; P.pity--; P.pulls--;
    out[9] = rollOne(true);
  }
  save();
  return out;
}
