import { CATEGORIES } from '../config/categories.js';
import { TIER_FANS_RANGE, getRarity } from '../config/rarity.js';
import { mulberry32, randInt, pick, weightedPick } from '../utils/random.js';

/**
 * 由 uid 生成确定性的 16 位十六进制串（用于拼 B站 图片 URL）。
 * 纯函数、无网络，保证同一 uid 永远得到同一头像地址。
 */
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

/**
 * 头像 URL：采用 B站 CDN 格式，并带尺寸参数限制（100×100 webp），
 * 绝不使用 Base64，避免把图片内联进 LocalStorage 撑爆 5MB 缓存。
 */
function avatarFor(uid) {
  return `https://i0.hdslb.com/bfs/face/${hashFor(uid)}.jpg@100w_100h.webp`;
}

/** Akie秋绘 隐藏卡（固定数据，稀有度 AKIE；仅通过抽卡 0.001% 彩蛋获得） */
export const AKIE_CARD = {
  uid: 'AKIE_1000001',
  name: 'Akie秋绘',
  avatar: avatarFor('AKIE_1000001'),
  fans: 1_234_567,
  category: '音乐',
  rarity: 'AKIE',
};

// 昵称片段（拼出更像 B站 UP主 的名字）
const NAME_PREFIX = ['老', '小', '阿', '大', '一', '喵', '皮', '闲', '夜', '山', '海', '风', '云', '墨', '清', '迟'];
const NAME_CORE = ['老师', '学长', '学姐', '同学', '大大', '君', '桑', '酱', '叔', '哥', '姐', '队长', '社长', '博主', '主播'];
const NAME_SUFFIX = ['说', '聊', '谈', '记', '实验室', '频道', '研究所', '观察', '日记', '指南', '百科', '工坊', '电台', '厨房', '健身房'];

function genName(rng) {
  return pick(rng, NAME_PREFIX) + pick(rng, NAME_CORE) + (rng() < 0.5 ? pick(rng, NAME_SUFFIX) : '');
}

// 粉丝数按档位权重分布（模拟真实：低粉多、高粉少）
const FANS_TIER_WEIGHTS = [
  { value: 'N',   weight: 40 },
  { value: 'R',   weight: 30 },
  { value: 'SR',  weight: 18 },
  { value: 'SSR', weight: 8 },
  { value: 'UR',  weight: 3.5 },
  { value: 'SP',  weight: 0.5 },
];

function sampleFans(rng) {
  const tier = weightedPick(rng, FANS_TIER_WEIGHTS);
  const [min, max] = TIER_FANS_RANGE[tier];
  return randInt(rng, min, max);
}

/**
 * 生成 Mock 数据：count 个不同粉丝数、不同分区的 UP主。
 * 使用种子随机保证可复现。
 *
 * @param {number} count 数量，默认 1000
 * @param {number} seed  随机种子
 * @returns {Array<{uid,name,avatar,fans,category,rarity}>}
 */
export function generateMockPool(count = 1000, seed = 20240901) {
  const rng = mulberry32(seed);
  const pool = [];
  for (let i = 0; i < count; i++) {
    const category = CATEGORIES[i % CATEGORIES.length].name;
    const uid = 'UP' + String(10_000_000 + i);
    const fans = sampleFans(rng);
    const name = genName(rng);
    pool.push({
      uid,
      name,
      avatar: avatarFor(uid),
      fans,
      category,
      rarity: getRarity(fans),
    });
  }
  return pool;
}

/**
 * 构建「内存版数据库」，结构与线上 fetch 的 JSON 解析结果一致：
 *   { catalog: [{id,name,icon}], poolsByName: { [分区名]: 卡牌[] } }
 *
 * 用于单元测试与无法联网时的兜底。
 */
export function buildMockDatabase(count = 1000, seed = 20240901) {
  const pool = generateMockPool(count, seed);
  const poolsByName = {};
  for (const cat of CATEGORIES) poolsByName[cat.name] = [];
  for (const card of pool) {
    if (!poolsByName[card.category]) poolsByName[card.category] = [];
    poolsByName[card.category].push(card);
  }
  return { catalog: CATEGORIES, poolsByName };
}

/**
 * 卡盒生成时按需合成的补充 UP主（真实数据不足时兜底）。
 */
export function synthesizeUp({ uid, category, fans }) {
  const name = genName(Math.random);
  return {
    uid: String(uid),
    name,
    avatar: avatarFor(uid),
    fans: Number(fans),
    category,
    rarity: getRarity(fans),
  };
}
