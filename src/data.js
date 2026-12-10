// Dragons (towers), enemies and waves. Names and epithets come from drago's src/game/characters.ts.
//
// The systems follow classic tower defense:
// - two damage types: physical (blocked by armor) and magic (blocked by magic resistance);
// - flying enemies take their own route and can only be hit by dragons that can hit air;
// - levels 1-3, then a level-4 awakening with two branches to choose from;
// - each dragon has a targeting priority (first / strongest / closest / last).
//
// faces: which way the dragon-form art looks in the source image ('L' or 'R').
// Stats: range in px (a cell is 40), rate = seconds between attacks, dmg per hit (dps for auras).
// Effects: slow (fraction) + slowTime, burn (dps) + burnTime, armorPierce (fraction of armor ignored),
// chain (targets), pierce (targets in a line), vuln (extra damage taken), stun (seconds), splash (radius).

export const DRAGONS = [
  {
    id: 'qinglong', faces: 'L', name: '苍临', epithet: '镇守东方的苍天之枪', color: '#5ad1c8',
    cost: 60, kind: 'spear', dtype: 'phys', air: false,
    range: 70, rate: 0.5, dmg: 14,
    attack: '近身单体，刺最前面的敌人',
    branches: {
      A: { name: '苍天贯日', desc: '一枪贯穿一条线上的三个敌人', range: 82, rate: 0.45, dmg: 34, pierce: 3 },
      B: { name: '孟章疾枪', desc: '出枪极快，无视三成护甲', range: 76, rate: 0.2, dmg: 26, armorPierce: 0.3 },
    },
  },
  {
    id: 'zhulong', faces: 'R', name: '钟晚晴', epithet: '双眸宿夜之龙', color: '#ff6a3d',
    cost: 90, kind: 'fire', dtype: 'magic', air: false,
    range: 82, rate: 1.25, dmg: 20, splash: 34, burn: 4, burnTime: 2,
    attack: '火球落地炸开，范围伤害并灼烧',
    branches: {
      A: { name: '烛阴昼夜', desc: '爆炸范围加倍，灼烧更烫', range: 92, rate: 1.1, dmg: 44, splash: 62, burn: 12, burnTime: 3 },
      B: { name: '衔烛长明', desc: '连发小火球，灼烧极重', range: 92, rate: 0.55, dmg: 22, splash: 24, burn: 26, burnTime: 3 },
    },
  },
  {
    id: 'xuanming', faces: 'L', name: '沈凝雪', epithet: '封冻万川的北冥之主', color: '#8fd8ff',
    cost: 80, kind: 'ice', dtype: 'magic', air: true,
    range: 80, rate: 1.0, dmg: 8, splash: 28, slow: 0.4, slowTime: 1.6,
    attack: '冰片小范围伤害，让敌人减速',
    branches: {
      A: { name: '北冥封川', desc: '大范围深度减速，敌人几乎走不动', range: 100, rate: 0.9, dmg: 18, splash: 50, slow: 0.65, slowTime: 2.2 },
      B: { name: '玄冥寒狱', desc: '被冰片打中的敌人受到的伤害提高三成', range: 92, rate: 0.85, dmg: 26, splash: 34, slow: 0.45, slowTime: 2, vuln: 0.3 },
    },
  },
  {
    id: 'yinglong', faces: 'R', name: '云霁', epithet: '斩神画江之翼', color: '#b6f0ff',
    cost: 110, kind: 'thunder', dtype: 'magic', air: true,
    range: 96, rate: 1.15, dmg: 22, chain: 3,
    attack: '落雷在敌人之间跳跃',
    branches: {
      A: { name: '画江雷网', desc: '雷霆连锁六个敌人', range: 110, rate: 0.95, dmg: 44, chain: 6 },
      B: { name: '斩神一击', desc: '一道天雷重击单体，并让它眩晕', range: 118, rate: 1.4, dmg: 150, chain: 1, stun: 0.6 },
    },
  },
  {
    id: 'fafnir', faces: 'R', name: '芙洛拉', epithet: '荒原上不眠的金库', color: '#ffd45a',
    cost: 130, kind: 'gun', dtype: 'phys', air: true,
    range: 150, rate: 1.9, dmg: 70, armorPierce: 0.3,
    attack: '远程单发重击，打得到飞行',
    branches: {
      A: { name: '黄金穿甲弹', desc: '完全无视护甲，子弹穿透两个敌人', range: 170, rate: 1.6, dmg: 170, armorPierce: 1, pierce: 2 },
      B: { name: '金库连射', desc: '射速翻倍以上', range: 160, rate: 0.7, dmg: 70, armorPierce: 0.3 },
    },
  },
  {
    id: 'apep', faces: 'R', name: '杜亚特', epithet: '吞噬落日的永夜之蛇', color: '#b77cff',
    cost: 100, kind: 'shadow', dtype: 'magic', air: true,
    range: 72, rate: 0.5, dps: 9,
    attack: '永夜光环，持续侵蚀范围内所有敌人',
    branches: {
      A: { name: '吞日之夜', desc: '侵蚀加重，光环里的敌人受到的伤害提高 25%', range: 86, rate: 0.5, dps: 26, vuln: 0.25 },
      B: { name: '冥河之锁', desc: '光环更大，并让里面的敌人减速', range: 100, rate: 0.5, dps: 14, slow: 0.3, slowTime: 0.6 },
    },
  },
];

// armor and mr are fractions of physical / magic damage blocked.
export const ENEMIES = {
  imp:    { name: '小魇', trait: '普通',  hp: 40,   speed: 38, gold: 7,   r: 9,  color: '#7a5cff', lives: 1 },
  runner: { name: '疾影', trait: '速度快', hp: 28,  speed: 74, gold: 8,   r: 7,  color: '#4ad7ff', lives: 1 },
  brute:  { name: '石甲', trait: '重甲',  hp: 170,  speed: 24, gold: 16,  r: 13, color: '#c08a5a', armor: 0.6, lives: 2 },
  ghost:  { name: '幽魂', trait: '高魔抗', hp: 90,  speed: 40, gold: 12,  r: 10, color: '#9ff2e0', mr: 0.6, lives: 1 },
  bat:    { name: '夜蝠', trait: '飞行',  hp: 48,   speed: 52, gold: 10,  r: 9,  color: '#ff7ab8', fly: true, lives: 1 },
  boss:   { name: '魇王', trait: '首领',  hp: 1000, speed: 18, gold: 150, r: 20, color: '#ff3d6e', armor: 0.3, mr: 0.3, lives: 5 },
};

export const MAX_WAVE = 20;

// Hand-made first ten waves, each teaching one threat; waves 11-20 remix them bigger.
const BASE = [
  [['imp', 8]],
  [['imp', 8], ['runner', 4]],
  [['imp', 10], ['brute', 2]],
  [['runner', 10], ['imp', 6]],
  [['imp', 10], ['brute', 3], ['boss', 1]],
  [['imp', 8], ['ghost', 5]],
  [['bat', 6], ['imp', 8]],
  [['brute', 5], ['ghost', 5]],
  [['runner', 14], ['bat', 6]],
  [['imp', 12], ['ghost', 5], ['bat', 4], ['boss', 1]],
];
const GAP = { imp: 0.7, runner: 0.45, brute: 1.5, ghost: 0.9, bat: 0.8, boss: 4 };

// A wave is a list of [type, count].
export function buildWave(w) {
  if (w <= BASE.length) return BASE[w - 1];
  const src = BASE[(w - 1) % BASE.length], k = 1 + 0.12 * (w - BASE.length);
  const out = src.filter(([t]) => t !== 'boss').map(([t, n]) => [t, Math.round(n * k)]);
  const extra = ['bat', 'ghost', 'brute', 'runner'][w % 4];
  const same = out.find(([t]) => t === extra);
  if (same) same[1] += Math.round(3 + w / 3); else out.push([extra, Math.round(3 + w / 3)]);
  if (w % 5 === 0) out.push(['boss', w >= 20 ? 2 : 1]);
  return out;
}
export const gapOf = (type) => GAP[type];

export function hpScale(w) {
  const k = w - 1;
  return 1 + 0.15 * k + 0.01 * k * k;
}
