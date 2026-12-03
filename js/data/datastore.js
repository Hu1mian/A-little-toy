import { getRarity } from '../config/rarity.js';

/**
 * 本地 JSON「数据库」加载层（v2：单一真实卡池）。
 *
 * 把所有 /data/pool_<id>.json 合并成一个全局真实 UP主 卡池，常驻内存；
 * 绝不写进 LocalStorage（那是游戏状态，体积受限）。
 * 分区字段仍保留在每张卡上，仅作为展示标签（不再用于卡盒）。
 */

const CATALOG_URL = './data/categories.json';
const SP_POOL_URL = './data/sp_pool.json';
const poolUrl = (id) => `./data/pool_${id}.json`;

let _db = null;

/**
 * 把 JSON 原始记录补全为标准卡牌对象；稀有度由粉丝数推导，显式 rarity 优先。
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

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * 加载全部数据，合并为单一卡池。
 * @param {Object} [opts] { onProgress }
 * @returns {Promise<{cards:Array,catalog:Array,failures:Array}>}
 */
export async function loadDatabase({ onProgress } = {}) {
  if (_db) return _db;

  onProgress?.('正在连接 B站数据中心…');

  let rawCatalog;
  try {
    rawCatalog = await fetchJson(CATALOG_URL);
  } catch (e) {
    throw new Error(`无法加载分区目录 categories.json：${e.message}`);
  }
  if (!Array.isArray(rawCatalog) || rawCatalog.length === 0) {
    throw new Error('categories.json 格式错误：应为非空数组');
  }

  const catalog = rawCatalog.map((c) => ({ id: String(c.id), name: String(c.name) }));

  const cards = [];
  const seen = new Set(); // uid 去重
  const failures = [];
  let done = 0;

  // 并行加载各分区卡池，合并进全局卡池
  const tasks = catalog.map(async (cat) => {
    try {
      const raw = await fetchJson(poolUrl(cat.id));
      for (const r of Array.isArray(raw) ? raw : []) {
        const card = hydrateCard(r, cat.name);
        if (seen.has(String(card.uid))) continue;
        seen.add(String(card.uid));
        cards.push(card);
      }
    } catch (e) {
      failures.push({ id: cat.id, name: cat.name, message: e.message });
    } finally {
      done += 1;
      onProgress?.(`正在连接 B站数据中心…（${done}/${catalog.length}）`);
    }
  });
  await Promise.all(tasks);

  // 可选 sp_pool：合并 1000w+ 的 SP（去重；AKIE 不进入卡池，作为彩蛋）
  try {
    const rawSp = await fetchJson(SP_POOL_URL);
    if (Array.isArray(rawSp)) {
      for (const item of rawSp) {
        const card = hydrateCard(item, item.category);
        if (card.rarity === 'AKIE') continue;
        if (!seen.has(String(card.uid))) {
          seen.add(String(card.uid));
          cards.push(card);
        }
      }
    }
  } catch {
    /* sp_pool 为可选文件 */
  }

  _db = { cards, catalog, failures };
  return _db;
}

export function getDatabase() {
  return _db;
}

export function resetDatabaseCache() {
  _db = null;
}
