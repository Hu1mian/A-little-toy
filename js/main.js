import { GAME_CONFIG } from './config/game.js';
import { STORAGE_KEYS, DATA_VERSION } from './config/storage-keys.js';
import { buildAllBoxes, buildBox } from './core/box.js';
import {
  drawCards, getBoxRemaining, removeDrawn, resetDrawn, resetAll as resetAllData,
} from './core/gacha.js';
import { storage } from './storage/storage.js';

/**
 * 装配入口：初始化、抽卡、图鉴、删除、卡盒重置。
 *
 * 数据来源：`initGame({ catalog, pools })` 由 datastore 从 /data/*.json 拉取后传入。
 * 重要：`catalog` 与 `pools` 只保存在**内存**（模块级变量），绝不写入 LocalStorage，
 * 以免超出 5MB 限制；LocalStorage 仅存游戏状态（卡盒 / 已抽 UID / 图鉴）。
 */

let catalog = [];      // [{ id, name, icon }]
let poolCache = {};    // { [分区名]: 卡牌[] }

/* ============================================================
   图鉴持久化（完整卡牌数据，跨卡盒重置保留）
   ============================================================ */

function readCodex() {
  return storage.getArray(STORAGE_KEYS.CODEX);
}

/** 把新抽到的卡并入图鉴（按 uid 去重） */
function addToCodex(cards) {
  if (!cards || !cards.length) return;
  const byUid = new Map(readCodex().map((c) => [String(c.uid), c]));
  for (const c of cards) byUid.set(String(c.uid), c);
  storage.set(STORAGE_KEYS.CODEX, Array.from(byUid.values()));
}

/** 迁移：老用户第一次进入时，用 卡盒 ∩ 已抽 回填图鉴 */
function ensureCodex() {
  if (storage.has(STORAGE_KEYS.CODEX)) return;
  const boxes = storage.get(STORAGE_KEYS.BOXES, {});
  const drawn = new Set(storage.getArray(STORAGE_KEYS.DRAWN).map(String));
  const cards = [];
  for (const box of Object.values(boxes)) {
    for (const c of box.cards || []) if (drawn.has(String(c.uid))) cards.push(c);
  }
  storage.set(STORAGE_KEYS.CODEX, cards);
}

/* ============================================================
   初始化
   ============================================================ */

/**
 * 初始化游戏。
 * @param {Object} opts
 * @param {Array}  opts.catalog 分区列表 [{id,name,icon}]
 * @param {Object} opts.pools   { [分区名]: 卡牌[] }
 * @param {boolean} [opts.force] 强制重建所有卡盒
 * @returns {{boxes:Object, catalog:Array, fresh:boolean, error?:string}}
 */
export function initGame({ catalog: cats = [], pools = {}, force = false } = {}) {
  catalog = Array.isArray(cats) ? cats : [];
  poolCache = pools || {};

  if (!force && storage.has(STORAGE_KEYS.INIT_FLAG)) {
    ensureCodex();
    return { boxes: storage.get(STORAGE_KEYS.BOXES, {}), catalog, fresh: false };
  }

  if (!catalog.length) {
    return { boxes: {}, catalog, fresh: false, error: '缺少分区数据，无法初始化卡盒' };
  }

  const boxes = buildAllBoxes(catalog, poolCache);

  storage.set(STORAGE_KEYS.BOXES, boxes);
  storage.set(STORAGE_KEYS.DRAWN, []);
  storage.set(STORAGE_KEYS.CODEX, []);
  storage.set(STORAGE_KEYS.VERSION, DATA_VERSION);
  storage.set(STORAGE_KEYS.INIT_FLAG, Date.now());

  if (typeof console !== 'undefined' && storage.size) {
    const kb = Math.round(storage.size() / 1024);
    console.info(`[gacha] 初始化完成，LocalStorage 占用约 ${kb} KB（上限约 5MB）`);
  }

  return { boxes, catalog, fresh: true };
}

/** 当前分区目录 */
export function getCatalog() {
  return catalog;
}

/** 读取全部卡盒 */
export function getBoxes() {
  return storage.get(STORAGE_KEYS.BOXES, {});
}

/* ============================================================
   抽卡
   ============================================================ */

/**
 * 抽卡。
 * @param {string} category 分区名
 * @param {number} [count] 抽取张数
 * @param {Object} [opts] 透传（rng / akieChance，便于测试）
 */
export function draw(category, count = 1, opts = {}) {
  const box = getBoxes()[category];
  if (!box) return { error: '卡盒不存在：' + category };
  const result = drawCards(box, count, storage, opts);
  addToCodex(result.cards); // 抽到的卡写入图鉴（含 AKIE 彩蛋）
  return { category, ...result };
}

/** 当前状态概览（已抽数量 + 各分区剩余）；drawn_cards 只解析一次 */
export function getStatus() {
  const boxes = getBoxes();
  const drawn = new Set(storage.getArray(STORAGE_KEYS.DRAWN).map(String));
  const summary = {};
  for (const cat of catalog) {
    const box = boxes[cat.name];
    if (!box) {
      summary[cat.name] = { id: cat.id, total: 0, remaining: 0, spIncluded: false };
      continue;
    }
    let remaining = 0;
    for (const c of box.cards) if (!drawn.has(String(c.uid))) remaining++;
    summary[cat.name] = { id: cat.id, total: box.total, remaining, spIncluded: box.spIncluded };
  }
  return { drawnCount: drawn.size, catalog, boxes: summary };
}

/** 获取某个卡盒中已抽到（已拥有）的卡牌 */
export function getOwnedCards(category) {
  const box = getBoxes()[category];
  if (!box) return [];
  const drawn = new Set(storage.getArray(STORAGE_KEYS.DRAWN));
  return box.cards.filter((c) => drawn.has(String(c.uid)));
}

/* ============================================================
   图鉴（全部已拥有）
   ============================================================ */

export function getAllOwnedCards() {
  return readCodex();
}

/**
 * 从图鉴删除一张卡：同时移除 LocalStorage 的 `drawn_cards` 记录与图鉴数据。
 * 删除后该卡重新变为“未抽中”，之后抽卡 / 重置卡盒可再次抽到。
 */
export function deleteCard(uid) {
  const key = String(uid);
  removeDrawn(storage, key);
  storage.set(STORAGE_KEYS.CODEX, readCodex().filter((c) => String(c.uid) !== key));
}

/* ============================================================
   卡盒重置（抽完后开启新卡盒）
   ============================================================ */

/**
 * 为该分区重建一个 60 张卡盒。
 * 新卡盒排除「已抽 / 图鉴 UID」与「其他卡盒已占用 UID」，确保 60 张都能抽。
 */
export function resetBox(category) {
  const boxes = getBoxes();
  if (!boxes[category]) return { error: '卡盒不存在：' + category };

  const cat = catalog.find((c) => c.name === category);
  if (!cat) return { error: '分区不存在：' + category };

  const pool = poolCache[cat.name] || [];
  const drawnSet = new Set(storage.getArray(STORAGE_KEYS.DRAWN).map(String));
  const codexSet = new Set(readCodex().map((c) => String(c.uid)));

  const usedUids = new Set([...drawnSet, ...codexSet]);
  for (const [name, b] of Object.entries(boxes)) {
    if (name === category) continue;
    for (const c of b.cards) usedUids.add(String(c.uid));
  }

  let seq = 0;
  const nextUid = () => 'SYN_' + Date.now().toString(36) + '_' + (seq++);
  const newBox = buildBox(cat.name, pool, { usedUids, nextUid });
  newBox.categoryId = cat.id;
  newBox.icon = cat.icon;

  boxes[category] = newBox;
  storage.set(STORAGE_KEYS.BOXES, boxes);
  return newBox;
}

/* ============================================================
   重置
   ============================================================ */

/** 清空已抽卡池 */
export function resetDrawnPool() {
  resetDrawn(storage);
}

/** 清空全部游戏状态（保留内存中的 catalog / pools，可立即重建） */
export function resetAll() {
  resetAllData(storage);
}

/** 「重置」按钮：清空状态并用已加载的 catalog / pools 重建 */
export function restartGame() {
  resetAllData(storage);
  return initGame({ catalog, pools: poolCache, force: true });
}

/** LocalStorage 估算占用（字节），用于检查 5MB 限制 */
export function getStorageUsage() {
  return storage.size ? storage.size() : 0;
}

/* ============================================================
   暴露到控制台（调试用）
   ============================================================ */

if (typeof window !== 'undefined') {
  window.CardGame = {
    initGame, getCatalog, getBoxes, draw, getStatus, getOwnedCards,
    getAllOwnedCards, deleteCard, resetBox, restartGame, getStorageUsage,
    resetDrawn: resetDrawnPool, resetAll,
  };
}

export default {
  initGame, getCatalog, getBoxes, draw, getStatus, getOwnedCards,
  getAllOwnedCards, deleteCard, resetBox, restartGame, getStorageUsage,
  resetDrawn: resetDrawnPool, resetAll,
};
