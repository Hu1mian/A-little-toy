import { tierGroup } from '../config/rarity.js';

/**
 * 图鉴过滤 / 排序（纯函数，便于单元测试）。
 *
 * 稀有度排序：SP > AKIE > UR > SSR > SR > R > N（数值越大越靠前）。
 * 其中 UR-9 ~ UR-0 统一归并为 'UR'。
 */
const RARITY_RANK = { SP: 7, AKIE: 6, UR: 5, SSR: 4, SR: 3, R: 2, N: 1 };

/** 稀有度归并：UR-* -> 'UR'，其余原样 */
export function rarityGroup(rarity) {
  return tierGroup(rarity);
}

/** 稀有度排序权重 */
export function rarityRankOf(rarity) {
  return RARITY_RANK[rarityGroup(rarity)] ?? 0;
}

/**
 * 过滤 + 排序图鉴卡片。
 * @param {Array} cards 卡牌数组
 * @param {Object} [opts]
 * @param {string} [opts.rarity]   'all' | 'SP' | 'AKIE' | 'UR' | 'SSR' | 'SR' | 'R' | 'N'
 * @param {string} [opts.category] 'all' | 分区名
 * @param {string} [opts.sort]     'rarity' | 'fans' | 'name'
 * @returns {Array}
 */
export function filterAndSortCards(cards, { rarity = 'all', category = 'all', sort = 'rarity' } = {}) {
  let list = Array.isArray(cards) ? cards.slice() : [];

  if (rarity !== 'all') list = list.filter((c) => rarityGroup(c.rarity) === rarity);
  if (category !== 'all') list = list.filter((c) => c.category === category);

  if (sort === 'rarity') {
    list.sort((a, b) => (rarityRankOf(b.rarity) - rarityRankOf(a.rarity)) || (b.fans - a.fans));
  } else if (sort === 'fans') {
    list.sort((a, b) => b.fans - a.fans);
  } else if (sort === 'name') {
    list.sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh'));
  }

  return list;
}
