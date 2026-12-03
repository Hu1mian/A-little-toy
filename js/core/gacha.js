import { STORAGE_KEYS } from '../config/storage-keys.js';
import { GAME_CONFIG } from '../config/game.js';
import { AKIE_CARD } from '../data/mock-data.js';
import { shuffle } from '../utils/random.js';

/**
 * 抽卡核心（v2：单一真实卡池，不放回）。
 *
 * 规则：
 *  1. 从全局卡池过滤掉 `drawn_cards` 已抽 UID；
 *  2. 等概率随机抽 count 张（无虚构角色，稀有度由真实粉丝数决定）；
 *  3. AKIE 彩蛋：每张抽出卡独立 0.001% 额外掉落 Akie秋绘；
 *  4. 实时写回 `drawn_cards`。
 */

/** 已抽取 UID 集合 */
export function getDrawnSet(storage) {
  return new Set(storage.get(STORAGE_KEYS.DRAWN, []));
}

/**
 * 从卡池抽 count 张。
 * @param {Array} pool 卡牌数组（真实 UP主）
 * @param {number} count
 * @param {StorageAdapter} storage
 * @param {Object} [opts] { rng, akieChance }
 */
export function drawFromPool(pool, count = 1, storage, opts = {}) {
  const rng = opts.rng || Math.random;
  const drawn = getDrawnSet(storage);

  const available = (pool || []).filter((c) => !drawn.has(String(c.uid)));
  const n = Math.max(0, Math.min(count, available.length));
  const picked = shuffle(rng, available).slice(0, n);

  // AKIE 彩蛋
  const akieChance = opts.akieChance ?? GAME_CONFIG.AKIE_DRAW_CHANCE;
  const akieUid = String(AKIE_CARD.uid);
  let akieDrawn = false;
  if (akieChance > 0 && !drawn.has(akieUid)) {
    for (let i = 0; i < picked.length; i++) {
      if (rng() < akieChance) { akieDrawn = true; break; }
    }
    if (akieDrawn) picked.push({ ...AKIE_CARD });
  }

  for (const c of picked) drawn.add(String(c.uid));
  storage.set(STORAGE_KEYS.DRAWN, Array.from(drawn));

  const remaining = available.length - n;
  return {
    cards: picked,
    count: picked.length,
    remaining,
    total: (pool || []).length,
    exhausted: remaining === 0,
    akieDrawn,
  };
}

/** 从已抽卡池移除指定 UID（图鉴删除后该卡可再次抽到） */
export function removeDrawn(storage, uid) {
  const key = String(uid);
  const next = storage.getArray(STORAGE_KEYS.DRAWN).filter((u) => String(u) !== key);
  storage.set(STORAGE_KEYS.DRAWN, next);
  return next;
}

/** 清空已抽卡池 */
export function resetDrawn(storage) {
  storage.set(STORAGE_KEYS.DRAWN, []);
}

/** 重置全部数据（含清理旧版遗留键） */
export function resetAll(storage) {
  storage.remove(STORAGE_KEYS.INIT_FLAG);
  storage.remove(STORAGE_KEYS.DRAWN);
  storage.remove(STORAGE_KEYS.CODEX);
  storage.remove(STORAGE_KEYS.BOXES);
  storage.remove(STORAGE_KEYS.POOL);
}
