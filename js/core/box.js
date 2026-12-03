import { GAME_CONFIG } from '../config/game.js';
import { TIER_FANS_RANGE, getRarity, tierGroup, isSSR, isUR } from '../config/rarity.js';
import { createCard } from './card.js';
import { synthesizeUp } from '../data/mock-data.js';
import { mulberry32, randInt, shuffle, weightedPick } from '../utils/random.js';

/**
 * 在指定档位的粉丝数区间内随机取一个粉丝数。
 * @param {Function} rng
 * @param {'N'|'R'|'SR'|'SSR'|'UR'|'SP'} tier
 */
function sampleFansInTier(rng, tier) {
  const [min, max] = TIER_FANS_RANGE[tier];
  return randInt(rng, min, max);
}

/**
 * 生成一个卡盒（默认 60 张）。
 *
 * 保底机制（结构保证）：
 *   - 必含 5 张 SSR、1 张 UR（UR-9 ~ UR-1）；
 *   - SP 按 GAME_CONFIG.SP_CHANCE 随机出现；
 *   - AKIE 为抽卡阶段的 0.001% 彩蛋（见 gacha.js），不进入卡盒；
 *   - 其余按 FILLER_WEIGHTS 填充为 N/R/SR。
 *
 * @param {string} category 分区名
 * @param {Array}  pool     该分区的卡池（卡牌对象，category 字段应与分区名一致）
 * @param {Object} [opts]
 * @param {Set}      [opts.usedUids] 已分配 UID 集合（跨卡盒去重）
 * @param {Function} [opts.nextUid]  生成新 UID 的函数
 * @param {Function} [opts.rng]      随机数函数
 * @returns {{category:string,total:number,createdAt:number,spIncluded:boolean,cards:Array}}
 */
export function buildBox(category, pool, opts = {}) {
  const rng = opts.rng || Math.random;
  const usedUids = opts.usedUids || new Set();
  const nextUid = opts.nextUid || (() => 'SYN_' + String(Math.floor(Math.random() * 1e9)));

  // 该分区尚未分配的种子 UP主
  const seeds = (pool || []).filter(
    (p) => p.category === category && !usedUids.has(String(p.uid)),
  );

  // 占用一张卡（登记 uid 并标准化）
  const claim = (c) => {
    usedUids.add(String(c.uid));
    return createCard(c);
  };

  // 合成一张指定档位的卡（真实数据不足时兜底，uid 保证全局唯一）
  const synthesize = (tier) => {
    const uid = makeUniqueUid(nextUid, usedUids);
    const fans = sampleFansInTier(rng, tier);
    const card = synthesizeUp({ uid, category, fans });
    usedUids.add(String(card.uid));
    return card;
  };

  // 从 seeds 里找一张指定档位（'N'|'R'|'SR'|'SSR'|'UR'|'SP'）的卡；找不到返回 null
  const pullSeed = (group) => {
    const idx = seeds.findIndex((p) => tierGroup(getRarity(p.fans)) === group);
    if (idx === -1) return null;
    const [c] = seeds.splice(idx, 1);
    return claim(c);
  };

  const cards = [];

  // 1) 保底 5 张 SSR
  for (let i = 0; i < GAME_CONFIG.GUARANTEED_SSR; i++) {
    cards.push(pullSeed('SSR') || synthesize('SSR'));
  }
  // 2) 保底 1 张 UR（UR-9 ~ UR-1）
  cards.push(pullSeed('UR') || synthesize('UR'));

  // 3) SP 随机出现（占用一个填充位）
  let spIncluded = false;
  if (rng() < GAME_CONFIG.SP_CHANCE) {
    cards.push(pullSeed('SP') || synthesize('SP'));
    spIncluded = true;
  }

  // 4) 优先用光该分区剩余种子（真实 UP主，可能带来额外高稀有度，属 bonus）
  while (seeds.length > 0 && cards.length < GAME_CONFIG.BOX_SIZE) {
    cards.push(claim(seeds.shift()));
  }

  // 5) 仍不足 60 张则按权重合成（N/R/SR）
  while (cards.length < GAME_CONFIG.BOX_SIZE) {
    const tier = weightedPick(rng, GAME_CONFIG.FILLER_WEIGHTS);
    cards.push(synthesize(tier));
  }

  // 洗牌，避免保底卡集中在盒首
  const shuffled = shuffle(rng, cards);

  return {
    category,
    total: shuffled.length,
    createdAt: Date.now(),
    spIncluded,
    cards: shuffled,
  };
}

/**
 * 一次性为所有分区生成卡盒，保证全局 UID 唯一。
 * @param {Array}  catalog      [{ id, name, icon }]
 * @param {Object} poolsByName  { [分区名]: 卡牌[] }
 * @param {Object} [opts]       透传给 buildBox（含 rng）
 * @returns {Object<string, Box>} { 分区名: 卡盒 }
 */
export function buildAllBoxes(catalog, poolsByName, opts = {}) {
  const usedUids = new Set();
  let seq = 0;
  const nextUid = () => 'SYN_' + Date.now().toString(36) + '_' + (seq++);
  const boxes = {};
  for (const cat of catalog) {
    const box = buildBox(cat.name, (poolsByName && poolsByName[cat.name]) || [], {
      ...opts, usedUids, nextUid,
    });
    box.categoryId = cat.id;
    box.icon = cat.icon;
    boxes[cat.name] = box;
  }
  return boxes;
}

/** 生成一个与 usedUids 不冲突的新 uid */
function makeUniqueUid(nextUid, usedUids) {
  for (let i = 0; i < 10000; i++) {
    const uid = String(nextUid());
    if (!usedUids.has(uid)) return uid;
  }
  return 'SYN_' + String(Math.floor(Math.random() * 1e9) + 1e9);
}

/**
 * 校验卡盒保底是否满足：60 张、≥5 SSR、≥1 UR。
 * @param {Box} box
 */
export function assertBoxGuarantee(box) {
  if (!box || !Array.isArray(box.cards)) return false;
  if (box.cards.length !== GAME_CONFIG.BOX_SIZE) return false;
  const ssr = box.cards.filter((c) => isSSR(c.rarity)).length;
  const ur = box.cards.filter((c) => isUR(c.rarity)).length;
  return ssr >= GAME_CONFIG.GUARANTEED_SSR && ur >= GAME_CONFIG.GUARANTEED_UR;
}

/** 便捷：用固定种子构建所有卡盒（可复现，便于测试） */
export function buildAllBoxesWithSeed(catalog, poolsByName, seed = 1) {
  const rng = mulberry32(seed);
  return buildAllBoxes(catalog, poolsByName, { rng });
}
