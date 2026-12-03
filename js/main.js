import { STORAGE_KEYS, DATA_VERSION } from './config/storage-keys.js';
import { drawFromPool, removeDrawn, resetAll as resetAllData } from './core/gacha.js';
import { storage } from './storage/storage.js';

/**
 * 装配入口（v2：单一真实卡池，取消分区卡盒）。
 *
 * 数据来源：`initGame({ cards })` 由 datastore 从 /data/*.json 加载后传入，
 * 只保存在**内存**，不写 LocalStorage；LocalStorage 仅存游戏状态（已抽 UID / 图鉴）。
 */

let pool = []; // 全局真实 UP主 卡池（内存）

/** 清理旧版（v1）遗留的假数据键，彻底移除虚构角色信息 */
function cleanupLegacy() {
  storage.remove('bili_gacha_initialized_v1'); // 旧版初始化标记
  storage.remove(STORAGE_KEYS.BOXES);          // 旧版分区卡盒（含虚构占位卡）
  storage.remove(STORAGE_KEYS.POOL);           // 旧版种子池
}

/* ============================================================
   图鉴
   ============================================================ */

function readCodex() {
  return storage.getArray(STORAGE_KEYS.CODEX);
}

function addToCodex(cards) {
  if (!cards || !cards.length) return;
  const byUid = new Map(readCodex().map((c) => [String(c.uid), c]));
  for (const c of cards) byUid.set(String(c.uid), c);
  storage.set(STORAGE_KEYS.CODEX, Array.from(byUid.values()));
}

/* ============================================================
   初始化
   ============================================================ */

export function initGame({ cards = [], force = false } = {}) {
  pool = Array.isArray(cards) ? cards : [];
  cleanupLegacy();
  if (!force && storage.has(STORAGE_KEYS.INIT_FLAG)) {
    return { fresh: false, total: pool.length };
  }

  storage.set(STORAGE_KEYS.DRAWN, []);
  storage.set(STORAGE_KEYS.CODEX, []);
  storage.set(STORAGE_KEYS.VERSION, DATA_VERSION);
  storage.set(STORAGE_KEYS.INIT_FLAG, Date.now());

  if (typeof console !== 'undefined' && storage.size) {
    console.info(`[gacha] 卡池 ${pool.length} 位真实 UP主，LocalStorage ${Math.round(storage.size() / 1024)} KB`);
  }
  return { fresh: true, total: pool.length };
}

/* ============================================================
   抽卡（单一卡池，不放回）
   ============================================================ */

export function draw(count = 1, opts = {}) {
  const result = drawFromPool(pool, count, storage, opts);
  addToCodex(result.cards);
  return result;
}

export function getStatus() {
  const drawn = storage.getArray(STORAGE_KEYS.DRAWN);
  return { drawnCount: drawn.length, total: pool.length, remaining: pool.length - drawn.length };
}

/** 卡池中出现的分区（用于图鉴分区筛选） */
export function getCategories() {
  const set = new Set();
  for (const c of pool) if (c.category) set.add(c.category);
  return [...set].sort();
}

export function getAllOwnedCards() {
  return readCodex();
}

/** 从图鉴删除一张卡：同步移除 drawn_cards 与图鉴记录，之后可再次抽到 */
export function deleteCard(uid) {
  const key = String(uid);
  removeDrawn(storage, key);
  storage.set(STORAGE_KEYS.CODEX, readCodex().filter((c) => String(c.uid) !== key));
}

/* ============================================================
   重置
   ============================================================ */

export function restartGame() {
  resetAllData(storage);
  return initGame({ cards: pool, force: true });
}

export function resetAll() {
  resetAllData(storage);
}

export function getStorageUsage() {
  return storage.size ? storage.size() : 0;
}

/* ============================================================
   暴露
   ============================================================ */

if (typeof window !== 'undefined') {
  window.CardGame = {
    initGame, draw, getStatus, getCategories, getAllOwnedCards,
    deleteCard, restartGame, resetAll, getStorageUsage,
  };
}

export default {
  initGame, draw, getStatus, getCategories, getAllOwnedCards,
  deleteCard, restartGame, resetAll, getStorageUsage,
};
