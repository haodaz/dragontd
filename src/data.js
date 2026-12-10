// Game data: heroes (dragons), towers, enemies, stages and the summon pool.
// Hero names and epithets come from drago's src/game/characters.ts; rarities follow drago too.
//
// Systems, following classic tower defense:
// - Two damage types: physical (blocked by armor) and magic (blocked by magic resistance).
// - Flying enemies take their own straight route; only units with air: true can hit them.
// - One hero per stage: she can fly anywhere on the field and has an ultimate that charges over time.
// - The rest of the field is standard towers in three families (cold steel, magic, firearms),
//   unlocked stage by stage, with three upgrade levels and a targeting priority.
// - Two kinds of attackers: walkers that follow the road and cost lives when they get through,
//   and the serpent chain (Zuma-style): one long body pushed from the tail. Breaking it leaves a
//   gap, and everything in front of the gap is pulled back until it rejoins the rest. If the head
//   ever reaches the heart, the stage is lost.
//
// Units: range in px (a cell is 40), rate = seconds between attacks, dmg per hit, dps for auras.
// Effects: slow (fraction) + slowTime, burn (dps) + burnTime, armorPierce (fraction of armor
// ignored), chain (targets), pierce (targets in a line), vuln (extra damage taken), stun (seconds),
// splash (radius).

export const RARITY = {
  SSR: { label: 'SSR', color: '#ff8a3d', glow: '#ffcf5a' },
  SR: { label: 'SR', color: '#8b63ff', glow: '#c3a6ff' },
  R: { label: 'R', color: '#3d9bff', glow: '#9fd4ff' },
};

// faces: which way the dragon-form art looks in the source image ('L' or 'R').
export const HEROES = [
  {
    id: 'qinglong', faces: 'L', name: '苍临', epithet: '镇守东方的苍天之枪', color: '#2fb8a8', rarity: 'SSR', element: '木 · 枪',
    kind: 'spear', dtype: 'phys', air: false, range: 80, rate: 0.42, dmg: 24, pierce: 2,
    attack: '近身长枪，一枪贯穿两个敌人',
    ult: { name: '苍龙破阵', cd: 26, desc: '以她为中心横扫一大圈，造成重击，并把魇蛇整条击退一段。', radius: 120, dmg: 200, knock: 80 },
  },
  {
    id: 'zhulong', faces: 'R', name: '钟晚晴', epithet: '双眸宿夜之龙', color: '#ff6a3d', rarity: 'SR', element: '火',
    kind: 'fire', dtype: 'magic', air: false, range: 92, rate: 1.1, dmg: 26, splash: 38, burn: 7, burnTime: 2,
    attack: '火球落地炸开，范围伤害并灼烧',
    ult: { name: '烛照九幽', cd: 28, desc: '在她脚下燃起一片火海，六秒内持续灼烧范围里的所有敌人。', radius: 105, dps: 48, time: 6 },
  },
  {
    id: 'xuanming', faces: 'L', name: '沈凝雪', epithet: '封冻万川的北冥之主', color: '#4cb6ff', rarity: 'SSR', element: '冰',
    kind: 'ice', dtype: 'magic', air: true, range: 92, rate: 0.9, dmg: 16, splash: 34, slow: 0.45, slowTime: 1.8,
    attack: '冰片小范围伤害，让敌人减速',
    ult: { name: '北冥冰封', cd: 30, desc: '冻住全场的敌人三秒半，魇蛇也会停下，并受到一次冰伤。', time: 3.5, dmg: 40 },
  },
  {
    id: 'yinglong', faces: 'R', name: '云霁', epithet: '斩神画江之翼', color: '#3fa9f5', rarity: 'SR', element: '雷',
    kind: 'thunder', dtype: 'magic', air: true, range: 100, rate: 1.0, dmg: 26, chain: 4,
    attack: '落雷在四个敌人之间跳跃',
    ult: { name: '应龙裂空', cd: 28, desc: '召来十二道天雷，劈向场上最强的敌人，被劈中的会眩晕片刻。', strikes: 12, dmg: 100, stun: 0.5 },
  },
  {
    id: 'fafnir', faces: 'R', name: '芙洛拉', epithet: '荒原上不眠的金库', color: '#e8a400', rarity: 'SR', element: '金 · 枪械',
    kind: 'gun', dtype: 'phys', air: true, range: 160, rate: 1.6, dmg: 88, armorPierce: 0.4,
    attack: '远程单发重击，无视四成护甲，打得到飞行',
    ult: { name: '黄金审判', cd: 26, desc: '朝最强的五个敌人各开一枪无视护甲的重弹，用这招击杀的敌人多掉金币。', shots: 5, dmg: 360, bounty: 15 },
  },
  {
    id: 'apep', faces: 'R', name: '杜亚特', epithet: '吞噬落日的永夜之蛇', color: '#9b5cff', rarity: 'SSR', element: '暗',
    kind: 'shadow', dtype: 'magic', air: true, range: 82, rate: 0.5, dps: 16, slow: 0.15, slowTime: 0.6,
    attack: '身边的暗影光环持续伤害所有敌人，并轻微减速',
    ult: { name: '吞日之蚀', cd: 30, desc: '六秒内全场敌人受到的伤害提高一半，魇蛇被拉回一大段。', vuln: 0.5, time: 6, knock: 120 },
  },
];
export const HERO = Object.fromEntries(HEROES.map((h) => [h.id, h]));
export const STARTER = 'zhulong';
export const HERO_MAX_LV = 10;
export const HERO_MAX_STARS = 5;
// Hero power from profile level and stars (duplicates from summons).
export const heroMul = (lv, stars) => (1 + 0.12 * (lv - 1)) * (1 + 0.1 * (stars - 1));
export const heroUpCost = (lv) => 60 + 50 * lv;

export const FAMILY = {
  cold: { name: '冷兵器', color: '#c9872f' },
  magic: { name: '魔法', color: '#8b63ff' },
  hot: { name: '热武器', color: '#ff6a3d' },
};
// unlock: the stage number (1-based) that brings this tower.
export const TOWERS = [
  {
    id: 'arrow', family: 'cold', name: '箭塔', unlock: 1, cost: 70, color: '#c9872f',
    kind: 'arrow', dtype: 'phys', air: true, range: 100, rate: 0.75, dmg: 10,
    attack: '弓手连射，单体物理伤害，什么都打得到', },
  {
    id: 'arcane', family: 'magic', name: '奥术塔', unlock: 2, cost: 90, color: '#8b63ff',
    kind: 'orb', dtype: 'magic', air: true, range: 92, rate: 1.15, dmg: 26,
    attack: '奥术飞弹，单体法术伤害，专打重甲', },
  {
    id: 'cannon', family: 'hot', name: '火炮', unlock: 3, cost: 110, color: '#ff6a3d',
    kind: 'shell', dtype: 'phys', air: false, range: 104, rate: 1.8, dmg: 30, splash: 38,
    attack: '炮弹落地爆炸，范围物理伤害，打不到飞行', },
  {
    id: 'frost', family: 'magic', name: '霜晶塔', unlock: 4, cost: 85, color: '#4cb6ff',
    kind: 'frost', dtype: 'magic', air: false, range: 86, rate: 1.0, dmg: 8, splash: 30, slow: 0.45, slowTime: 1.6,
    attack: '冰晶炸开，小范围减速，拖住快的敌人', },
  {
    id: 'musket', family: 'hot', name: '火铳塔', unlock: 5, cost: 100, color: '#e8a400',
    kind: 'bullet', dtype: 'phys', air: true, range: 112, rate: 0.55, dmg: 13, armorPierce: 0.5,
    attack: '火铳快射，无视一半护甲，也能打飞行', },
  {
    id: 'ballista', family: 'cold', name: '弩车', unlock: 6, cost: 120, color: '#a86b2d',
    kind: 'bolt', dtype: 'phys', air: false, range: 132, rate: 2.1, dmg: 52, pierce: 4,
    attack: '巨弩一箭贯穿一条线上的四个敌人，最适合打魇蛇', },
];
export const TOWER = Object.fromEntries(TOWERS.map((t) => [t.id, t]));
export const TOWER_MAX_LV = 3;
export const towerUpCost = (def, lv) => Math.round(def.cost * (0.6 + 0.35 * lv));
// Level scaling for towers: damage +50% per level, range +8%, slow +0.05.
export const towerStat = (def, lv, k) => {
  const v = def[k];
  if (v === undefined) return v;
  if (k === 'dmg' || k === 'burn') return v * (1 + 0.5 * (lv - 1));
  if (k === 'range') return v * (1 + 0.08 * (lv - 1));
  if (k === 'slow') return Math.min(0.75, v + 0.05 * (lv - 1));
  return v;
};

// Walkers. r = body radius, speed px/s, lives = lives lost if it gets through.
export const ENEMIES = {
  imp: { name: '小魇', trait: '普通', hp: 34, speed: 36, gold: 6, r: 8, color: '#7a5cff', lives: 1 },
  runner: { name: '疾影', trait: '速度快', hp: 24, speed: 70, gold: 7, r: 7, color: '#ff5ab4', lives: 1 },
  brute: { name: '石甲', trait: '重甲', hp: 150, speed: 22, gold: 14, r: 12, color: '#6f7d99', lives: 2, armor: 0.6 },
  ghost: { name: '幽魂', trait: '高魔抗', hp: 80, speed: 38, gold: 11, r: 10, color: '#7fd8c8', lives: 1, mr: 0.6 },
  bat: { name: '夜蝠', trait: '飞行', hp: 42, speed: 50, gold: 9, r: 9, color: '#c25cff', lives: 1, fly: true },
  boss: { name: '魇王', trait: '首领', hp: 900, speed: 17, gold: 120, r: 18, color: '#d23a7a', lives: 5, armor: 0.3, mr: 0.3 },
};
// The serpent chain. Segment kinds mix in by the wave's "mix" letters: n plain, A armored, M warded.
export const SEG = 14;
export const CHAIN = {
  name: '魇蛇', trait: '连绵长链',
  hp: 22, gold: 2, headGold: 12, r: 7.5,
  kinds: {
    n: { color: '#8a63ff', armor: 0, mr: 0 },
    A: { color: '#6f7d99', armor: 0.55, mr: 0 },
    M: { color: '#7fd8c8', armor: 0, mr: 0.55 },
  },
  retract: 75, // px/s that a broken-off front piece slides back
};

// ---- Stages ----------------------------------------------------------------------------------
// route: ground waypoints in cell coordinates on the 9x13 field; the heart sits at the last one.
// waves: groups of [type, count] or ['chain', segments, mix, speed].
export const STAGES = [
  {
    name: '林间小径', route: [[4, -1.2], [4, 3], [1, 3], [1, 7], [7, 7], [7, 10], [4, 10], [4, 12]],
    gold: 240, lives: 20, hp: 0.8, reward: { gem: 900, coin: 300 },
    intro: '第一次出征。造几座箭塔，指挥你的龙，试试大招，再认识一下魇蛇。',
    waves: [[['imp', 6]], [['imp', 8], ['runner', 3]], [['chain', 12, 'n', 15]], [['imp', 10], ['runner', 5]], [['imp', 8], ['chain', 18, 'n', 15]]],
  },
  {
    name: '溪畔石桥', route: [[1, -1.2], [1, 2], [7, 2], [7, 5], [1, 5], [1, 8], [7, 8], [7, 11], [4, 11], [4, 12]],
    gold: 260, lives: 20, hp: 1.15, reward: { gem: 150, coin: 350 },
    intro: '石甲穿着重甲，物理伤害只剩四成，用新的奥术塔对付它。',
    waves: [[['imp', 8]], [['brute', 2], ['imp', 6]], [['ghost', 4], ['imp', 8]], [['chain', 20, 'n', 16]], [['runner', 8], ['brute', 3]], [['ghost', 5], ['brute', 3], ['imp', 8]], [['chain', 24, 'nA', 16]]],
  },
  {
    name: '晚霞山道', route: [[7, -1.2], [7, 3], [1, 3], [1, 6], [5, 6], [5, 9], [1, 9], [1, 11], [4, 11], [4, 12]],
    gold: 280, lives: 20, hp: 1.3, reward: { gem: 175, coin: 400 },
    intro: '夜蝠会从空中直线飞来，火炮打不到它，记得留一些能对空的塔。',
    waves: [[['imp', 10]], [['bat', 5], ['imp', 6]], [['brute', 4], ['imp', 10]], [['chain', 24, 'nA', 16]], [['bat', 8], ['ghost', 4]], [['runner', 10], ['brute', 3]], [['boss', 1], ['imp', 10]], [['chain', 28, 'nAM', 17], ['bat', 6]]],
  },
  {
    name: '冰湖', route: [[4, -1.2], [4, 2], [7, 2], [7, 6], [1, 6], [1, 10], [4, 10], [4, 12]],
    gold: 300, lives: 20, hp: 1.45, reward: { gem: 200, coin: 450 },
    intro: '疾影成群冲过来，霜晶塔能让它们慢下来。',
    waves: [[['runner', 10]], [['imp', 12], ['bat', 4]], [['chain', 26, 'nM', 17]], [['runner', 14], ['ghost', 4]], [['brute', 5], ['bat', 6]], [['boss', 1], ['runner', 10]], [['chain', 30, 'nAM', 18]], [['runner', 16], ['bat', 8], ['brute', 3]]],
  },
  {
    name: '古城墙下', route: [[1, -1.2], [1, 4], [4, 4], [4, 1], [7, 1], [7, 9], [3, 9], [3, 11], [4, 11], [4, 12]],
    gold: 320, lives: 20, hp: 1.6, reward: { gem: 225, coin: 500 },
    intro: '石甲和魇王越来越多，火铳塔能无视一半护甲。',
    waves: [[['brute', 4], ['imp', 8]], [['bat', 8]], [['chain', 28, 'nA', 17]], [['brute', 6], ['ghost', 6]], [['boss', 1], ['bat', 6]], [['runner', 14], ['brute', 4]], [['chain', 32, 'AM', 18]], [['boss', 2], ['imp', 14]], [['chain', 24, 'nA', 18], ['bat', 10]]],
  },
  {
    name: '龙骨谷', route: [[7, -1.2], [7, 2], [2, 2], [2, 5], [6, 5], [6, 8], [2, 8], [2, 11], [4, 11], [4, 12]],
    gold: 340, lives: 20, hp: 1.75, reward: { gem: 250, coin: 550 },
    intro: '魇蛇越来越长。弩车一箭贯穿一整排，打断它最快。',
    waves: [[['chain', 26, 'n', 18]], [['runner', 12], ['bat', 6]], [['brute', 6], ['ghost', 6]], [['chain', 34, 'nAM', 18]], [['boss', 1], ['runner', 12]], [['bat', 12], ['ghost', 6]], [['chain', 38, 'AM', 19]], [['boss', 2], ['brute', 6]], [['chain', 30, 'nA', 19], ['runner', 14]]],
  },
  {
    name: '雷鸣高原', route: [[4, -1.2], [4, 1], [1, 1], [1, 4], [7, 4], [7, 7], [1, 7], [1, 10], [7, 10], [7, 11], [4, 11], [4, 12]],
    gold: 360, lives: 20, hp: 1.75, reward: { gem: 275, coin: 600 },
    intro: '路很长，敌人也很多，好好用你的龙去补漏。',
    waves: [[['imp', 16], ['runner', 8]], [['chain', 34, 'nA', 18]], [['bat', 12], ['brute', 4]], [['ghost', 10], ['runner', 10]], [['boss', 2], ['imp', 12]], [['chain', 40, 'nAM', 19]], [['bat', 14], ['ghost', 8]], [['brute', 10], ['runner', 14]], [['boss', 2], ['chain', 30, 'AM', 19]]],
  },
  {
    name: '永夜河畔', route: [[7, -1.2], [7, 2], [1, 2], [1, 5], [7, 5], [7, 8], [1, 8], [1, 11], [4, 11], [4, 12]],
    gold: 380, lives: 20, hp: 2.0, reward: { gem: 300, coin: 650 },
    intro: '两条魇蛇一前一后，先打断前面那条。',
    waves: [[['runner', 16], ['bat', 6]], [['chain', 36, 'nA', 19]], [['brute', 8], ['ghost', 8]], [['chain', 24, 'nM', 20], ['chain', 24, 'nA', 19]], [['boss', 2], ['bat', 10]], [['runner', 20], ['brute', 6]], [['chain', 44, 'AM', 20]], [['boss', 3], ['ghost', 10]], [['chain', 34, 'nAM', 20], ['bat', 14]]],
  },
  {
    name: '龙心祭坛', route: [[1, -1.2], [1, 3], [4, 3], [4, 1], [7, 1], [7, 6], [2, 6], [2, 9], [6, 9], [6, 11], [4, 11], [4, 12]],
    gold: 400, lives: 20, hp: 2.2, reward: { gem: 400, coin: 800 },
    intro: '最后一战，所有敌人都会出现。',
    waves: [[['imp', 20], ['runner', 10]], [['chain', 40, 'nA', 20]], [['bat', 16], ['ghost', 8]], [['brute', 10], ['boss', 1]], [['chain', 30, 'nM', 20], ['runner', 16]], [['boss', 3], ['bat', 10]], [['chain', 48, 'AM', 21]], [['brute', 12], ['ghost', 12], ['runner', 16]], [['boss', 4], ['chain', 40, 'nAM', 21]]],
  },
];
// HP grows within a stage as the waves go on.
export const hpAt = (stage, wave) => stage.hp * (1 + 0.1 * (wave - 1));
export const GAP = { imp: 0.75, runner: 0.45, brute: 1.4, ghost: 0.9, bat: 0.65, boss: 3 };

// ---- Summons (in-game currency only) -----------------------------------------------------------
export const GACHA = {
  one: 100, ten: 900,
  rates: { SSR: 0.1, SR: 0.4 }, // the rest are coin pouches (R)
  pity: 30,                     // an SSR is guaranteed within this many pulls
  pouch: 300, dupCoins: 400,    // coins for an R pull, and for a duplicate past max stars
};
