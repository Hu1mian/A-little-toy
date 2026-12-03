/**
 * B站数据抓取脚本（Node.js，零依赖，原生 fetch）。
 *
 * 抓取**真实** UP主（真实 mid / 昵称 / 头像 / 粉丝数），写入 /data/pool_<id>.json，
 * 替换 scripts/gen-sample-data.mjs 生成的假数据。
 *
 * 数据源（已实测可用，2026-12）：
 *   - nav                                     → 拿 WBI 密钥（未登录也返回 wbi_img）
 *   - x/web-interface/ranking/v2?rid=<tid>    → 分区排行榜作者 owner(mid/name/face)
 *   - x/web-interface/popular?ps=50&pn=<n>    → 全站热门（分页），补充更多 UP主
 *   - x/relation/stat?vmid=<mid>              → 真实粉丝数 follower
 *   （注：archive/partitions、dynamic/region 已被 B站 下架，不再使用）
 *
 * 分配策略：收集所有真实 UP主 → 按粉丝数降序 → 轮询平均分到 36 个分区，
 *   这样每个分区都能分到一定数量的高粉丝（SSR/UR/SP）UP主，且 uid 全局唯一。
 *
 * 用法：node fetch_data.js
 * 可选环境变量：BILI_COOKIE / MIN_FANS / MAX_PER_CATEGORY / CONCURRENCY / REQUEST_DELAY_MS / POPULAR_PAGES
 */
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CATEGORIES } from './js/config/categories.js';

const CONFIG = {
  cookie: process.env.BILI_COOKIE || '',
  minFans: Number(process.env.MIN_FANS || 10_000),
  maxPerCategory: Number(process.env.MAX_PER_CATEGORY || 60),
  concurrency: Number(process.env.CONCURRENCY || 3),
  requestDelayMs: Number(process.env.REQUEST_DELAY_MS || 200),
  popularPages: Number(process.env.POPULAR_PAGES || 24),
  spThreshold: 10_000_000,
};

const DATA_DIR = join(process.cwd(), 'data');
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** ranking/v2 可用（有排行榜）的分区 tid */
const VALID_TIDS = [1, 3, 4, 5, 23, 36, 119, 129, 155, 160, 177, 181, 188, 223];

/* ---------- fetch 封装 ---------- */
async function biliFetch(url, { params, headers } = {}) {
  const u = new URL(url);
  if (params) for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const res = await fetch(u, {
    headers: {
      'User-Agent': UA,
      Referer: 'https://www.bilibili.com/',
      ...(CONFIG.cookie ? { Cookie: CONFIG.cookie } : {}),
      ...headers,
    },
    signal: AbortSignal.timeout(15_000),
  });
  return res.json();
}

/* ---------- WBI 签名 ---------- */
const MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
  33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61,
  26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36,
  20, 34, 44, 52,
];

let _wbiKeys = null;
async function getWbiKeys() {
  if (_wbiKeys) return _wbiKeys;
  const data = await biliFetch('https://api.bilibili.com/x/web-interface/nav');
  const imgUrl = data?.data?.wbi_img?.img_url || '';
  const subUrl = data?.data?.wbi_img?.sub_url || '';
  const imgKey = imgUrl.split('/').pop().split('.')[0];
  const subKey = subUrl.split('/').pop().split('.')[0];
  if (!imgKey || !subKey) throw new Error('无法获取 WBI keys（建议提供 BILI_COOKIE）');
  _wbiKeys = { imgKey, subKey };
  return _wbiKeys;
}
function getMixinKey({ imgKey, subKey }) {
  const raw = imgKey + subKey;
  return MIXIN_KEY_ENC_TAB.map((i) => raw[i]).join('').slice(0, 32);
}
function signWbi(params, mixinKey) {
  const wts = Math.round(Date.now() / 1000);
  const obj = { ...params, wts };
  const query = Object.keys(obj)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(obj[k]).replace(/[!'()*]/g, ''))}`)
    .join('&');
  const w_rid = createHash('md5').update(query + mixinKey).digest('hex');
  return { query, w_rid };
}
async function wbiGet(url, params) {
  const mixinKey = getMixinKey(await getWbiKeys());
  const { query, w_rid } = signWbi(params, mixinKey);
  return biliFetch(`${url}?${query}&w_rid=${w_rid}`);
}

/* ---------- 重试（应对 -352 风控） ---------- */
async function withRetry(fn, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i === tries - 1) throw e;
      await sleep(1200 * (i + 1));
    }
  }
}

/* ---------- 接口 ---------- */
async function fetchRanking(tid) {
  const data = await wbiGet('https://api.bilibili.com/x/web-interface/ranking/v2', {
    rid: tid, type: 'all',
  });
  if (data.code !== 0) throw new Error(`ranking code=${data.code}`);
  return (data.data?.list || [])
    .map((v) => (v.owner ? { mid: v.owner.mid, name: v.owner.name, face: v.owner.face } : null))
    .filter(Boolean);
}

async function fetchPopular(page) {
  const data = await biliFetch('https://api.bilibili.com/x/web-interface/popular', {
    params: { ps: 50, pn: page },
  });
  if (data.code !== 0) throw new Error(`popular code=${data.code}`);
  const list = (data.data?.list || [])
    .map((v) => (v.owner ? { mid: v.owner.mid, name: v.owner.name, face: v.owner.face } : null))
    .filter(Boolean);
  return { list, noMore: !!data.data?.no_more };
}

async function fetchFans(mid) {
  const data = await biliFetch('https://api.bilibili.com/x/relation/stat', { params: { vmid: mid } });
  if (data.code !== 0) return null;
  return data.data?.follower ?? null;
}

function normalizeAvatar(url) {
  if (!url) return '';
  let u = String(url).replace(/^http:/, 'https:');
  u = u.split('@')[0];
  return `${u}@100w_100h.webp`;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/* ---------- 主流程 ---------- */
async function main() {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(
    join(DATA_DIR, 'categories.json'),
    JSON.stringify(CATEGORIES.map((c) => ({ id: c.id, name: c.name, icon: c.icon })), null, 2),
  );

  // 1) 收集真实 UP主（按 mid 去重）
  const owners = new Map();
  const add = (list) => { for (const o of list) if (o.mid && !owners.has(o.mid)) owners.set(o.mid, o); };

  console.log('① 抓取分区排行榜…');
  for (const tid of VALID_TIDS) {
    try {
      const list = await withRetry(() => fetchRanking(tid));
      add(list);
      await sleep(CONFIG.requestDelayMs);
      console.log(`   tid=${tid} +${list.length}`);
    } catch (e) {
      console.warn(`   tid=${tid} 失败：${e.message}`);
    }
  }

  console.log('② 抓取全站热门…');
  for (let p = 1; p <= CONFIG.popularPages; p++) {
    try {
      const { list, noMore } = await withRetry(() => fetchPopular(p));
      add(list);
      await sleep(CONFIG.requestDelayMs);
      console.log(`   popular pn=${p} +${list.length}${noMore ? ' (no_more)' : ''}`);
      if (noMore) break;
    } catch (e) {
      console.warn(`   popular pn=${p} 失败：${e.message}`);
    }
  }

  const mids = [...owners.keys()];
  console.log(`③ 去重后 ${mids.length} 位 UP主，查询粉丝数…`);

  // 2) 查粉丝
  const fans = await mapLimit(mids, CONFIG.concurrency, async (mid) => {
    await sleep(CONFIG.requestDelayMs);
    return withRetry(() => fetchFans(mid), 2).catch(() => null);
  });

  // 3) 过滤 + 排序
  const all = [];
  mids.forEach((mid, i) => {
    const f = fans[i];
    if (f == null || f < CONFIG.minFans) return;
    const o = owners.get(mid);
    if (!o || !o.face) return;
    all.push({ uid: mid, name: o.name, avatar: normalizeAvatar(o.face), fans: f });
  });
  all.sort((a, b) => b.fans - a.fans);
  console.log(`④ 有效 ${all.length} 位（fans ≥ ${CONFIG.minFans} 且有头像）`);

  // 4) 轮询平均分配到 36 个分区
  const buckets = CATEGORIES.map(() => []);
  const spPool = [];
  let bi = 0;
  for (const card of all) {
    // 跳过已满的分区，找到下一个未满的
    let guard = 0;
    while (buckets[bi].length >= CONFIG.maxPerCategory && guard++ < buckets.length) {
      bi = (bi + 1) % buckets.length;
    }
    if (buckets[bi].length >= CONFIG.maxPerCategory) break; // 全部已满

    buckets[bi].push({ uid: card.uid, name: card.name, avatar: card.avatar, fans: card.fans });
    if (card.fans >= CONFIG.spThreshold) {
      spPool.push({ uid: card.uid, name: card.name, avatar: card.avatar, fans: card.fans, category: CATEGORIES[bi].name });
    }
    bi = (bi + 1) % buckets.length;
  }

  // 5) 写文件
  CATEGORIES.forEach((cat, i) => {
    writeFileSync(join(DATA_DIR, `pool_${cat.id}.json`), JSON.stringify(buckets[i], null, 2));
  });
  spPool.push({
    uid: 'AKIE_1000001', name: 'Akie秋绘', avatar: '', fans: 1_234_567,
    category: '音乐', rarity: 'AKIE',
  });
  writeFileSync(join(DATA_DIR, 'sp_pool.json'), JSON.stringify(spPool, null, 2));

  const counts = buckets.map((b) => b.length).join(',');
  console.log(`⑤ 完成：各分区卡数=[${counts}]，SP ${spPool.length - 1} 张 + AKIE`);
}

main().catch((e) => {
  console.error('❌ 抓取失败：', e.message);
  process.exit(1);
});
