import { STORAGE_KEYS } from '../config/storage-keys.js';
import { GAME_CONFIG } from '../config/game.js';
import { AKIE_CARD } from '../data/mock-data.js';
import { shuffle } from '../utils/random.js';

/**
 * 抽卡核心逻辑（盒内不放回）。
 *
 * 规则：
 *  1. 抽取时过滤掉 LocalStorage `drawn_cards` 中已存在的 UID（已抽卡池）；
 *  2. 从卡盒剩余卡中随机抽 count 张；
 *  3. 抽卡结果实时写回 LocalStorage（`drawn_cards` 追加新 UID）。
 *
 * 保底：卡盒在生成时已保证含 5 SSR + 1 UR，盒内不放回抽取，
 *       因此抽满整个卡盒必然拿到 ≥5 SSR + ≥1 UR。
 *
 * AKIE 彩蛋：每张「抽出卡」独立 0.001% 概率额外掉落 Akie秋绘（不占卡盒名额）。
 */

/** 读取已抽取 UID 集合 */
export function getDrawnSet(storage) {
  return new Set(storage.get(STORAGE_KEYS.DRAWN, []));
}

/** 盒内剩余（未抽取）卡 */
export function getBoxRemaining(box, storage) {
  const drawn = getDrawnSet(storage);
  return (box && box.cards ? box.cards : []).filter((c) => !drawn.has(String(c.uid)));
}

/**
 * 从单个卡盒抽取 count 张卡。
 * @param {Box} box 卡盒
 * @param {number} count 抽取张数
 * @param {StorageAdapter} storage 存储适配器
 * @param {Object} [opts] { rng, akieChance }
 * @returns {{cards:Array,count:number,remaining:number,total:number,exhausted:boolean,akieDrawn:boolean}}
 */
export function drawCards(box, count = 1, storage, opts = {}) {
  const rng = opts.rng || Math.random;
  const drawn = getDrawnSet(storage);

  // 过滤已抽 UID
  const available = (box && box.cards ? box.cards : []).filter(
    (c) => !drawn.has(String(c.uid)),
  );

  const n = Math.max(0, Math.min(count, available.length));
  const picked = shuffle(rng, available).slice(0, n);

  // —— AKIE 彩蛋：每张「抽出卡」独立极小概率，额外掉落 Akie秋绘 ——
  // 不占用卡盒名额，也不影响剩余计算；AKIE 全局仅一张（已拥有则不再掉落）。
  const akieChance = opts.akieChance ?? GAME_CONFIG.AKIE_DRAW_CHANCE;
  const akieUid = String(AKIE_CARD.uid);
  let akieDrawn = false;
  if (akieChance > 0 && !drawn.has(akieUid)) {
    for (let i = 0; i < picked.length; i++) {
      if (rng() < akieChance) {
        akieDrawn = true;
        break;
      }
    }
    if (akieDrawn) picked.push({ ...AKIE_CARD });
  }

  // 实时写回已抽卡池（含 AKIE）
  for (const c of picked) drawn.add(String(c.uid));
  storage.set(STORAGE_KEYS.DRAWN, Array.from(drawn));

  const remaining = available.length - n; // AKIE 不算卡盒名额
  return {
    cards: picked,
    count: picked.length,
    remaining,
    total: box ? box.total : 0,
    exhausted: remaining === 0,
    akieDrawn,
  };
}

/**
 * 从已抽卡池中移除指定 UID（图鉴删除）。
 * 删除后该卡重新变为“未抽中”，之后抽卡 / 重置卡盒可再次抽到。
 * @returns {Array} 更新后的已抽 UID 列表
 */
export function removeDrawn(storage, uid) {
  const key = String(uid);
  const next = storage.getArray(STORAGE_KEYS.DRAWN).filter((u) => String(u) !== key);
  storage.set(STORAGE_KEYS.DRAWN, next);
  return next;
}

/** 清空已抽卡池（保留卡盒，用于测试/重抽） */
export function resetDrawn(storage) {
  storage.set(STORAGE_KEYS.DRAWN, []);
}

/** 重置全部数据（清掉初始化标记与图鉴，下次进入重新初始化） */
export function resetAll(storage) {
  storage.remove(STORAGE_KEYS.INIT_FLAG);
  storage.remove(STORAGE_KEYS.POOL);
  storage.remove(STORAGE_KEYS.BOXES);
  storage.remove(STORAGE_KEYS.DRAWN);
  storage.remove(STORAGE_KEYS.CODEX);
}
