/**
 * B站数据抓取脚本（Node.js / axios）—— 本地运行，生成 /data/ JSON 数据库。
 *
 * 为什么需要本地跑：
 *   浏览器直接请求 B站 接口会被 CORS 拦截，所以用 Node 在本地抓取，
 *   抓完把 JSON 提交到仓库，GitHub Pages 上的前端再 fetch 这些静态文件。
 *
 * 用法：
 *   npm install axios
 *   node fetch_data.js
 *
 * 可选环境变量：
 *   BILI_COOKIE        登录 Cookie（强烈建议提供，可显著降低风控 / 提高成功率）
 *   MIN_FANS           最低粉丝数，默认 10000
 *   MAX_PER_CATEGORY   每个分区最多保存多少位 UP主，默认 150
 *   RANKING_PAGES      每个分区抓取页数，默认 3（每页 50）
 *   CONCURRENCY        并发数，默认 4
 *   REQUEST_DELAY_MS   每次请求间隔（限速），默认 120ms
 *
 * 实现要点：
 *   1. WBI 签名：nav 接口取 wbi_img，按固定字符表拼 mixinKey，md5 生成 w_rid；
 *   2. 分区发现：拉取 B站分区树，按中文名匹配 tid（找不到则用兜底表，再找不到跳过）；
 *   3. 按分区抓取「最新视频」列表，取视频作者 owner（mid/name/face）；
 *   4. 逐个作者查询粉丝数（relation/stat），按粉丝数区间过滤（>= MIN_FANS）；
 *   5. 写入 data/pool_<id>.json；1000w+ 的单独汇总到 data/sp_pool.json（附 Akie秋绘）。
 *
 * 注意：B站 接口/风控随时可能调整，如遇 -352 / -412 请降低频率或补充 Cookie。
 */
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CATEGORIES } from './js/config/categories.js';

/* ---------- 依赖（axios 缺失时给出友好提示） ---------- */
let axios;
try {
  ({ default: axios } = await import('axios'));
} catch {
  console.error('❌ 缺少依赖 axios，请先运行：npm install axios');
  process.exit(1);
}

/* ---------- 配置 ---------- */
const CONFIG = {
  cookie: process.env.BILI_COOKIE || '',
  minFans: Number(process.env.MIN_FANS || 10_000),
  maxPerCategory: Number(process.env.MAX_PER_CATEGORY || 150),
  rankingPages: Number(process.env.RANKING_PAGES || 3),
  concurrency: Number(process.env.CONCURRENCY || 4),
  requestDelayMs: Number(process.env.REQUEST_DELAY_MS || 120),
  spThreshold: 10_000_000, // 1000w+
};

const DATA_DIR = join(process.cwd(), 'data');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const http = axios.create({
  timeout: 15_000,
  headers: {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
    Referer: 'https://www.bilibili.com/',
    ...(CONFIG.cookie ? { Cookie: CONFIG.cookie } : {}),
  },
});

/* ---------- WBI 签名 ---------- */
// 固定字符表（B站 WBI 混入密钥的取字符顺序）
const MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
  33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61,
  26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36,
  20, 34, 44, 52,
];

let _wbiKeys = null;

/** 从 nav 接口取 wbi_img 的 img/sub key */
async function getWbiKeys() {
  if (_wbiKeys) return _wbiKeys;
  const { data } = await http.get('https://api.bilibili.com/x/web-interface/nav');
  const imgUrl = data?.data?.wbi_img?.img_url || '';
  const subUrl = data?.data?.wbi_img?.sub_url || '';
  const imgKey = imgUrl.split('/').pop().split('.')[0];
  const subKey = subUrl.split('/').pop().split('.')[0];
  if (!imgKey || !subKey) {
    throw new Error('无法获取 WBI keys（nav 接口可能被风控，建议提供 BILI_COOKIE）');
  }
  _wbiKeys = { imgKey, subKey };
  return _wbiKeys;
}

/** 由 imgKey + subKey 计算 32 位 mixinKey */
function getMixinKey({ imgKey, subKey }) {
  const raw = imgKey + subKey;
  return MIXIN_KEY_ENC_TAB.map((i) => raw[i]).join('').slice(0, 32);
}

/** 给参数加 wts 并生成 w_rid 签名 */
function signWbi(params, mixinKey) {
  const wts = Math.round(Date.now() / 1000);
  const obj = { ...params, wts };
  const query = Object.keys(obj)
    .sort()
    .map((k) => {
      const v = String(obj[k]).replace(/[!'()*]/g, '');
      return `${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
    })
    .join('&');
  const w_rid = createHash('md5').update(query + mixinKey).digest('hex');
  return { query, w_rid };
}

/** 带 WBI 签名的 GET */
async function wbiGet(url, params) {
  const mixinKey = getMixinKey(await getWbiKeys());
  const { query, w_rid } = signWbi(params, mixinKey);
  const res = await http.get(`${url}?${query}&w_rid=${w_rid}`);
  return res.data;
}

/* ---------- 工具 ---------- */

/** 并发限制：最多 limit 个 Promise 同时执行 */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await fn(items[i], i);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, worker);
  await Promise.all(workers);
  return results;
}

/** 头像 URL 规范化：强制 https、去掉旧尺寸参数、追加 100x100 webp */
function normalizeAvatar(url) {
  if (!url) return '';
  let u = String(url).replace(/^http:/, 'https:');
  u = u.split('@')[0];
  return `${u}@100w_100h.webp`;
}

/* ---------- B站 接口封装 ---------- */

/** 拉取 B站分区树，返回 分区名 -> tid */
async function getPartitions() {
  const { data } = await http.get('https://api.bilibili.com/x/web-interface/archive/partitions');
  const tree = data?.data || [];
  const map = new Map();
  const walk = (node) => {
    if (node && node.tid !== undefined && node.name) map.set(node.name, node.tid);
    if (node && Array.isArray(node.subs)) node.subs.forEach(walk);
  };
  tree.forEach(walk);
  return map;
}

/** 兜底 tid（分区树匹配不到时使用，可自行调整） */
const FALLBACK_TID = {
  番剧: 13, 国创: 167, 纪录片: 177, 电影: 23, 电视剧: 11, 综艺: 71,
  影视: 181, 娱乐: 5, 音乐: 3, 舞蹈: 129, 动画: 1, 鬼畜: 119,
  游戏: 4, 知识: 36, 科技数码: 95, 汽车: 223, 美食: 76, 动物: 75,
};

/** 按分区名找 tid：精确匹配 -> 包含匹配 -> 兜底表 */
function findTid(partitionMap, name) {
  if (partitionMap.has(name)) return partitionMap.get(name);
  for (const [n, tid] of partitionMap) {
    if (n.includes(name) || name.includes(n)) return tid;
  }
  return FALLBACK_TID[name] ?? null;
}

/** 分区「最新视频」列表 -> 作者去重列表（mid/name/face） */
async function fetchRegionOwners(tid, page) {
  const { data } = await http.get('https://api.bilibili.com/x/web-interface/dynamic/region', {
    params: { rid: tid, ps: 50, pn: page },
  });
  if (data.code !== 0) throw new Error(`region 接口返回 ${data.code} ${data.message || ''}`);
  return (data.data?.archives || [])
    .map((v) => (v.owner ? { mid: v.owner.mid, name: v.owner.name, face: v.owner.face } : null))
    .filter(Boolean);
}

/** 查询某 UP主 的粉丝数 */
async function fetchFans(mid) {
  const { data } = await http.get('https://api.bilibili.com/x/relation/stat', {
    params: { vmid: mid },
  });
  if (data.code !== 0) return null;
  return data.data?.follower ?? null;
}

/* ---------- 主流程 ---------- */
async function main() {
  mkdirSync(DATA_DIR, { recursive: true });

  console.log('① 拉取 B站分区树…');
  const partitionMap = await getPartitions();
  console.log(`   共 ${partitionMap.size} 个分区（含子分区）`);

  // 始终写一份分区目录（id/name/icon）
  writeFileSync(
    join(DATA_DIR, 'categories.json'),
    JSON.stringify(CATEGORIES.map((c) => ({ id: c.id, name: c.name, icon: c.icon })), null, 2),
  );

  const spPool = new Map(); // uid -> card（1000w+）

  for (const cat of CATEGORIES) {
    const tid = findTid(partitionMap, cat.name);
    if (!tid) {
      console.warn(`⚠️  跳过【${cat.name}】：未匹配到 B站 分区 tid（可在 FALLBACK_TID 中补充）`);
      continue;
    }
    console.log(`\n② 抓取【${cat.name}】 tid=${tid}`);

    try {
      // 收集作者（翻页）
      const owners = new Map();
      for (let p = 1; p <= CONFIG.rankingPages; p++) {
        const list = await fetchRegionOwners(tid, p);
        for (const o of list) if (!owners.has(o.mid)) owners.set(o.mid, o);
        await sleep(CONFIG.requestDelayMs);
        if (list.length === 0) break;
      }
      const mids = [...owners.keys()];
      console.log(`   发现 ${mids.length} 位作者，查询粉丝数…`);

      // 并发查粉丝
      const fansList = await mapLimit(mids, CONFIG.concurrency, async (mid) => {
        await sleep(CONFIG.requestDelayMs);
        try {
          return await fetchFans(mid);
        } catch {
          return null;
        }
      });

      // 过滤 + 组装
      const cards = [];
      for (let i = 0; i < mids.length; i++) {
        const fans = fansList[i];
        if (fans == null || fans < CONFIG.minFans) continue;
        const o = owners.get(mids[i]);
        const card = { uid: o.mid, name: o.name, avatar: normalizeAvatar(o.face), fans };
        cards.push(card);
        if (fans >= CONFIG.spThreshold) spPool.set(String(o.mid), { ...card, category: cat.name });
      }

      cards.sort((a, b) => b.fans - a.fans);
      const saved = cards.slice(0, CONFIG.maxPerCategory);
      writeFileSync(
        join(DATA_DIR, `pool_${cat.id}.json`),
        JSON.stringify(saved, null, 2),
      );
      console.log(`   ✅ 保存 ${saved.length} 位 UP主 -> data/pool_${cat.id}.json`);
    } catch (e) {
      console.warn(`⚠️  【${cat.name}】抓取失败，保留原有文件：${e.message}`);
    }
  }

  // SP 卡池（1000w+ 与 Akie秋绘）
  const spList = [...spPool.values()].sort((a, b) => b.fans - a.fans);
  spList.push({
    uid: 'AKIE_1000001',
    name: 'Akie秋绘',
    avatar: '',
    fans: 1_234_567,
    category: '音乐',
    rarity: 'AKIE',
  });
  writeFileSync(join(DATA_DIR, 'sp_pool.json'), JSON.stringify(spList, null, 2));
  console.log(`\n✅ 全部完成：${CATEGORIES.length} 个分区，SP ${spList.length - 1} 张 + AKIE`);
}

main().catch((e) => {
  console.error('❌ 抓取失败：', e.message);
  process.exit(1);
});
