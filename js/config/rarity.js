/**
 * 稀有度规则（粉丝数 -> 稀有度）。
 *
 *   N      灰色   1w ~ 5w        [10,000, 50,000)
 *   R      绿色   5w ~ 15w       [50,000, 150,000)
 *   SR     蓝色   15w ~ 50w      [150,000, 500,000)
 *   SSR    金色   50w ~ 100w     [500,000, 1,000,000)
 *   UR-9~1 红色   100w ~ 999w    [1,000,000, 10,000,000)  下标 = 10 - floor(fans / 100w)
 *   SP     镜碎   1000w以上      [10,000,000, +∞)         镜碎全息特效
 *   AKIE   隐藏   特定UP主 Akie秋绘（不由粉丝数推导，固定卡）
 *
 * 边界说明：需求中「UR-9 到 UR-0」与「SP：1000w以上」在 1000w 档重合。
 * 本实现约定：1000w（1000万）及以上直接判定为 SP（镜碎全息），
 * UR-9 ~ UR-1 覆盖 100w ~ 999w；UR-0 即 1000w 档，按需求以 SP 呈现。
 * 如需把 UR-0 作为独立档位，只需修改 getRarity 中 10_000_000 的判定分支。
 */

/** 稀有度排序（从小到大，越大越稀有），含 UR-0 用于排序完整性 */
export const RARITY_ORDER = [
  'N', 'R', 'SR', 'SSR',
  'UR-9', 'UR-8', 'UR-7', 'UR-6', 'UR-5', 'UR-4', 'UR-3', 'UR-2', 'UR-1', 'UR-0',
  'SP', 'AKIE',
];

/** 稀有度展示元信息 */
export const RARITY_META = {
  N:    { label: 'N',    color: '#8a8f98', desc: '普通' },
  R:    { label: 'R',    color: '#3fbf6b', desc: '稀有' },
  SR:   { label: 'SR',   color: '#2f7bff', desc: '超稀有' },
  SSR:  { label: 'SSR',  color: '#f5a623', desc: '超级稀有' },
  UR:   { label: 'UR',   color: '#ff3b30', desc: '红色稀有' },
  SP:   { label: 'SP',   color: '#e645ff', desc: '镜碎全息' },
  AKIE: { label: 'AKIE', color: '#111827', desc: '隐藏卡' },
};

/** 各档粉丝数区间（[min, max]，含两端），用于卡盒生成时按档取样 */
export const TIER_FANS_RANGE = {
  N:   [10_000, 49_999],
  R:   [50_000, 149_999],
  SR:  [150_000, 499_999],
  SSR: [500_000, 999_999],
  UR:  [1_000_000, 9_999_999],      // 保底 UR：UR-9 ~ UR-1
  SP:  [10_000_000, 20_000_000],    // 1000w以上（SP）
};

const UR_BASE = 10;

/**
 * 由粉丝数推导稀有度。
 * @param {number} fans 粉丝数
 * @returns {string} 稀有度标识，如 'N' | 'R' | 'SR' | 'SSR' | 'UR-9'...'UR-1' | 'SP'
 */
export function getRarity(fans) {
  const n = Number(fans);
  if (!Number.isFinite(n) || n < 0) return 'N';
  if (n >= 10_000_000) return 'SP';                            // 1000w以上 -> SP
  if (n >= 1_000_000) return 'UR-' + (UR_BASE - Math.floor(n / 1_000_000)); // UR-9 .. UR-1
  if (n >= 500_000) return 'SSR';
  if (n >= 150_000) return 'SR';
  if (n >= 50_000) return 'R';
  return 'N';
}

/** 获取稀有度展示信息（UR-* 统一返回 UR 红色） */
export function getRarityMeta(rarity) {
  if (typeof rarity === 'string' && rarity.startsWith('UR')) return RARITY_META.UR;
  return RARITY_META[rarity] || RARITY_META.N;
}

export function isSSR(rarity) { return rarity === 'SSR'; }
export function isUR(rarity) { return typeof rarity === 'string' && rarity.startsWith('UR'); }
export function isSP(rarity) { return rarity === 'SP'; }
export function isAKIE(rarity) { return rarity === 'AKIE'; }

/** 稀有度排序权重（越大越稀有），未知返回 -1 */
export function rarityRank(rarity) {
  const i = RARITY_ORDER.indexOf(rarity);
  return i === -1 ? -1 : i;
}

/** 把 'UR-9' 等 UR 归并到统一的 'UR' 档，便于保底匹配 */
export function tierGroup(rarity) {
  if (typeof rarity === 'string' && rarity.startsWith('UR')) return 'UR';
  return rarity;
}
