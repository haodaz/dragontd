// faces: which way the dragon-form art looks in the source image ('L' or 'R').
// Dragons (towers), enemies and waves. Names and epithets come from drago's src/game/characters.ts.

export const DRAGONS = [
  {
    id: 'qinglong', faces: 'L', name: '苍临', epithet: '镇守东方的苍天之枪', role: '长枪', color: '#5ad1c8',
    cost: 60, range: 72, rate: 0.5, dmg: 15, kind: 'spear',
    desc: '出枪快，近身刺穿最前面的敌人。',
    dragon: { range: 88, rate: 0.28, dmg: 34, hits: 3, desc: '青龙出海，一枪贯穿三个敌人。' },
  },
  {
    id: 'zhulong', faces: 'R', name: '钟晚晴', epithet: '双眸宿夜之龙', role: '火', color: '#ff6a3d',
    cost: 90, range: 82, rate: 1.25, dmg: 22, splash: 34, kind: 'fire',
    desc: '烛火落地炸开，伤到一小片敌人。',
    dragon: { range: 96, rate: 1.0, dmg: 48, splash: 60, burn: 14, desc: '烛九阴睁眼，烈焰炸得更开，还会持续灼烧。' },
  },
  {
    id: 'xuanming', faces: 'L', name: '沈凝雪', epithet: '封冻万川的北冥之主', role: '冰', color: '#8fd8ff',
    cost: 80, range: 80, rate: 1.0, dmg: 9, splash: 28, slow: 0.4, slowTime: 1.6, kind: 'ice',
    desc: '冰片让敌人放慢脚步。',
    dragon: { range: 100, rate: 0.9, dmg: 22, splash: 46, slow: 0.65, slowTime: 2.2, desc: '北冥封川，范围冰冻，敌人几乎走不动。' },
  },
  {
    id: 'yinglong', faces: 'R', name: '云霁', epithet: '斩神画江之翼', role: '雷', color: '#b6f0ff',
    cost: 110, range: 96, rate: 1.15, dmg: 24, chain: 3, kind: 'thunder',
    desc: '落雷在敌人之间跳跃，一次打三个。',
    dragon: { range: 112, rate: 0.9, dmg: 52, chain: 6, desc: '应龙振翼，雷霆连锁六个敌人。' },
  },
  {
    id: 'fafnir', faces: 'R', name: '芙洛拉', epithet: '荒原上不眠的金库', role: '金枪', color: '#ffd45a',
    cost: 130, range: 150, rate: 1.9, dmg: 78, armorPierce: 4, kind: 'gun',
    desc: '射程最远，一发重击，无视部分护甲。',
    dragon: { range: 175, rate: 1.4, dmg: 190, armorPierce: 99, pierce: 2, desc: '黄金巨龙开炮，完全无视护甲，子弹穿透两个敌人。' },
  },
  {
    id: 'apep', faces: 'R', name: '杜亚特', epithet: '吞噬落日的永夜之蛇', role: '暗', color: '#b77cff',
    cost: 100, range: 74, rate: 0.5, dps: 10, kind: 'shadow',
    desc: '永夜光环，持续侵蚀范围里的所有敌人。',
    dragon: { range: 92, rate: 0.5, dps: 28, vuln: 0.25, desc: '混沌之蛇吞下落日，范围内敌人受到的伤害提高 25%。' },
  },
];

export const ENEMIES = {
  imp:    { name: '小魇', hp: 36,   speed: 38, gold: 7,  r: 9,  color: '#7a5cff', lives: 1 },
  runner: { name: '疾影', hp: 26,   speed: 70, gold: 8,  r: 7,  color: '#4ad7ff', lives: 1 },
  brute:  { name: '石甲', hp: 170,  speed: 24, gold: 18, r: 13, color: '#c08a5a', armor: 5, lives: 2 },
  wisp:   { name: '磷火', hp: 70,   speed: 46, gold: 11, r: 9,  color: '#7dff9a', regen: 6, lives: 1 },
  boss:   { name: '魇王', hp: 1250, speed: 18, gold: 150, r: 20, color: '#ff3d6e', armor: 8, lives: 5 },
};

export const MAX_WAVE = 20;

// A wave is a list of [type, count, gap seconds].
export function buildWave(w) {
  const groups = [];
  const n = (a, b) => Math.round(a + b * w);
  groups.push(['imp', n(6, 1.2), 0.75]);
  if (w >= 2) groups.push(['runner', n(2, 0.9), 0.5]);
  if (w >= 4) groups.push(['brute', n(0, 0.45), 1.6]);
  if (w >= 6) groups.push(['wisp', n(0, 0.6), 0.9]);
  if (w % 5 === 0) groups.push(['boss', w >= 15 ? 2 : 1, 4]);
  return groups.filter((g) => g[1] > 0);
}

export function hpScale(w) {
  const k = w - 1;
  return 1 + 0.2 * k + 0.012 * k * k;
}
