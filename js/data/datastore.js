import { getRarity } from '../config/rarity.js';

/**
 * 本地 JSON「数据库」加载层。
 *
 * 设计要点（满足 GitHub Pages 静态部署 + 5MB LocalStorage 限制）：
 *  - 用原生 `fetch('./data/xxx.json')` 读取同仓库数据，同源无需跨域；
 *  - 所有 JSON 只在页面加载时请求一次，解析后常驻**内存**（模块级缓存）；
 *  - 绝不把整份 JSON 写进 LocalStorage（那是游戏状态的地方，体积有上限）；
 *  - 各分区并行加载；某个分区失败不影响其他分区，并汇总失败列表供 UI 弹窗。
 */

const CATALOG_URL = './data/categories.json';
const SP_POOL_URL = './data/sp_pool.json';
const poolUrl = (id) => `./data/pool_${id}.json`;

/** 内存缓存：`{ catalog, poolsById, poolsByName, uidIndex, failures }` */
let _db = null;

/**
 * 把 JSON 原始记录（{uid,name,avatar,fans}）补全为标准卡牌对象。
 * 稀有度由粉丝数推导；若记录显式带 rarity（如 AKIE）则优先使用。
 * @param {Object} raw
 * @param {string} [categoryName] 分区名（pool_<id>.json 由文件名决定）
 */
export function hydrateCard(raw, categoryName) {
  const fans = Number(raw && raw.fans) || 0;
  return {
    uid: String(raw && raw.uid),
    name: String((raw && raw.name) ?? ''),
    avatar: String((raw && raw.avatar) ?? ''),
    fans,
    category: categoryName ?? String((raw && raw.category) ?? ''),
    rarity: (raw && raw.rarity) || getRarity(fans),
  };
}

/** fetch JSON，非 2xx 直接抛错（带状态码与地址，便于排查） */
async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * 加载全部数据（分区目录 + 各分区卡池 + 可选 sp_pool）。
 * @param {Object} [opts]
 * @param {(msg:string)=>void} [opts.onProgress] 进度回调（用于 Loading 文案）
 * @returns {Promise<{catalog:Array,poolsById:Object,poolsByName:Object,uidIndex:Map,failures:Array}>}
 */
export async function loadDatabase({ onProgress } = {}) {
  if (_db) return _db;

  onProgress?.('正在连接 B站数据中心…');

  // 1) 分区目录（致命依赖：失败即抛错）
  let rawCatalog;
  try {
    rawCatalog = await fetchJson(CATALOG_URL);
  } catch (e) {
    throw new Error(`无法加载分区目录 categories.json：${e.message}`);
  }
  if (!Array.isArray(rawCatalog) || rawCatalog.length === 0) {
    throw new Error('categories.json 格式错误：应为非空数组');
  }

  const catalog = rawCatalog.map((c) => ({
    id: String(c.id),
    name: String(c.name),
    icon: String(c.icon ?? '🎴'),
  }));
  const nameToId = new Map(catalog.map((c) => [c.name, c.id]));

  // 2) 各分区卡池（并行；单分区失败仅记录，不影响全局）
  const poolsById = {};
  const failures = [];
  let done = 0;

  const tasks = catalog.map(async (cat) => {
    try {
      const raw = await fetchJson(poolUrl(cat.id));
      const list = Array.isArray(raw) ? raw : [];
      return { id: cat.id, cards: list.map((r) => hydrateCard(r, cat.name)) };
    } catch (e) {
      failures.push({ id: cat.id, name: cat.name, message: e.message });
      return { id: cat.id, cards: [] };
    } finally {
      done += 1;
      onProgress?.(`正在连接 B站数据中心…（${done}/${catalog.length}）`);
    }
  });

  const results = await Promise.all(tasks);
  for (const r of results) poolsById[r.id] = r.cards;

  // 3) 可选 sp_pool：合并进对应分区；AKIE 仅作为抽卡彩蛋，不进入卡盒
  try {
    const rawSp = await fetchJson(SP_POOL_URL);
    if (Array.isArray(rawSp)) {
      for (const item of rawSp) {
        const card = hydrateCard(item, item.category);
        if (card.rarity === 'AKIE') continue; // AKIE 仅作为抽卡彩蛋，不进入卡盒
        const id = nameToId.get(card.category);
        if (id && poolsById[id]) {
          // 去重：SP 卡可能已随分区卡池分发，避免重复
          if (!poolsById[id].some((c) => String(c.uid) === String(card.uid))) {
            poolsById[id].push(card);
          }
        }
      }
    }
  } catch {
    /* sp_pool.json 为可选文件，缺失不报错 */
  }

  // 4) 以分区名建立索引（卡盒/UI 均以中文分区名为主键）
  const poolsByName = {};
  for (const cat of catalog) poolsByName[cat.name] = poolsById[cat.id] || [];

  // 5) 全局 uid 索引（便于按 UID 反查卡牌）
  const uidIndex = new Map();
  for (const cards of Object.values(poolsByName)) {
    for (const c of cards) uidIndex.set(String(c.uid), c);
  }

  _db = { catalog, poolsById, poolsByName, uidIndex, failures };
  return _db;
}

/** 读取已加载的数据库（未加载返回 null） */
export function getDatabase() {
  return _db;
}

/** 清空内存缓存（测试用） */
export function resetDatabaseCache() {
  _db = null;
}
