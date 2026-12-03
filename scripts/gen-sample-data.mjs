/**
 * 示例数据生成器（开发用）。
 *
 * 生成 /data/ 下的示例 JSON 数据库，让项目在没有网络、没跑 fetch_data.js 时也能直接运行：
 *   - data/categories.json     分区目录
 *   - data/pool_<id>.json      每个分区的卡池
 *   - data/sp_pool.json        1000w+ 的 SP 卡 + Akie秋绘
 *
 * 真实数据请运行 `node fetch_data.js` 抓取覆盖。
 * 运行：node scripts/gen-sample-data.mjs
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CATEGORIES } from '../js/config/categories.js';

const OUT = join(process.cwd(), 'data');
mkdirSync(OUT, { recursive: true });

/* ---------- 可复现随机 ---------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20240901);
const randInt = (min, max) => Math.floor(rng() * (max - min + 1)) + min;
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- 头像 URL ---------- */
function hashFor(uid) {
  const s = String(uid);
  let h1 = 0xdeadbeef ^ s.length;
  let h2 = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}
const avatarFor = (uid) => `https://i0.hdslb.com/bfs/face/${hashFor(uid)}.jpg@100w_100h.webp`;

/* ---------- 昵称 ---------- */
const PREFIX = ['老', '小', '阿', '大', '一', '喵', '皮', '闲', '夜', '山', '海', '风', '云', '墨', '清', '迟'];
const CORE = ['老师', '学长', '学姐', '同学', '大大', '君', '桑', '酱', '叔', '哥', '姐', '队长', '社长', '博主', '主播'];
const SUFFIX = ['说', '聊', '谈', '记', '实验室', '频道', '研究所', '观察', '日记', '指南', '百科', '工坊', '电台', '厨房', '健身房'];
const genName = () => pick(PREFIX) + pick(CORE) + (rng() < 0.5 ? pick(SUFFIX) : '');

/* ---------- 粉丝数区间 & 每分区配额 ---------- */
const RANGES = {
  N: [10_000, 49_999],
  R: [50_000, 149_999],
  SR: [150_000, 499_999],
  SSR: [500_000, 999_999],
  UR: [1_000_000, 9_999_999],
  SP: [10_000_000, 20_000_000],
};
// 每个分区 100 张：50 N / 30 R / 11 SR / 6 SSR / 3 UR（足以满足 5SSR+1UR 保底）
const QUOTA = [['N', 50], ['R', 30], ['SR', 11], ['SSR', 6], ['UR', 3]];

let uidSeq = 10_000_000;
const nextUid = () => (uidSeq += 1);

/* ---------- 写 categories.json ---------- */
writeFileSync(
  join(OUT, 'categories.json'),
  JSON.stringify(CATEGORIES.map((c) => ({ id: c.id, name: c.name, icon: c.icon })), null, 2),
);

/* ---------- 写各分区卡池 ---------- */
for (const cat of CATEGORIES) {
  const cards = [];
  for (const [tier, n] of QUOTA) {
    const [min, max] = RANGES[tier];
    for (let i = 0; i < n; i++) {
      const uid = nextUid();
      cards.push({ uid, name: genName(), avatar: avatarFor(uid), fans: randInt(min, max) });
    }
  }
  shuffle(cards);
  writeFileSync(join(OUT, `pool_${cat.id}.json`), JSON.stringify(cards, null, 2));
}

/* ---------- 写 sp_pool.json（1000w+ 与 Akie秋绘） ---------- */
const spPool = [];
CATEGORIES.forEach((cat, i) => {
  if (i % 2 !== 0) return; // 一半分区各放 1 张 SP
  const uid = nextUid();
  spPool.push({ uid, name: genName(), avatar: avatarFor(uid), fans: randInt(RANGES.SP[0], RANGES.SP[1]), category: cat.name });
});
spPool.push({
  uid: 'AKIE_1000001',
  name: 'Akie秋绘',
  avatar: avatarFor('AKIE_1000001'),
  fans: 1_234_567,
  category: '音乐',
  rarity: 'AKIE',
});
writeFileSync(join(OUT, 'sp_pool.json'), JSON.stringify(spPool, null, 2));

console.log(`✅ 生成完成：${CATEGORIES.length} 个分区，共 ${uidSeq - 10_000_000} 张种子卡 + ${spPool.length} 张特殊卡`);
