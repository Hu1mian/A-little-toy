import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CATEGORIES } from '../js/config/categories.js';
import { hydrateCard } from '../js/data/datastore.js';

const DATA = join(process.cwd(), 'data');

// ---------- 1. categories.json ----------
console.log('1) categories.json…');
const catalog = JSON.parse(readFileSync(join(DATA, 'categories.json'), 'utf8'));
assert.ok(Array.isArray(catalog), 'categories.json 是数组');
assert.strictEqual(catalog.length, CATEGORIES.length, '分区数量一致');
for (const c of catalog) {
  assert.ok(c.id && c.name && c.icon, '分区含 id/name/icon');
}

// ---------- 2. 每个分区卡池 ----------
console.log('2) 各分区卡池…');
let total = 0;
const seen = new Set();
for (const c of catalog) {
  const raw = JSON.parse(readFileSync(join(DATA, `pool_${c.id}.json`), 'utf8'));
  assert.ok(Array.isArray(raw) && raw.length > 0, `pool_${c.id}.json 非空`);

  const tiers = [];
  for (const r of raw) {
    assert.ok(r.uid !== undefined, '有 uid');
    assert.ok(r.name && r.avatar, '有 name/avatar');
    assert.ok(Number.isFinite(r.fans) && r.fans >= 10_000, 'fans >= 1w');
    const k = String(r.uid);
    assert.ok(!seen.has(k), `uid 全局唯一被破坏: ${k}`);
    seen.add(k);
    tiers.push(hydrateCard(r, c.name).rarity);
    total += 1;
  }

  // 该分区能凑出 5 SSR + 1 UR（否则卡盒会走合成兜底，这里要求示例数据满足）
  const ssr = tiers.filter((t) => t === 'SSR').length;
  const ur = tiers.filter((t) => t.startsWith('UR')).length;
  assert.ok(ssr >= 5, `${c.name} SSR 数量不足（${ssr}）`);
  assert.ok(ur >= 1, `${c.name} UR 数量不足（${ur}）`);
}

// ---------- 3. sp_pool.json ----------
console.log('3) sp_pool.json…');
const sp = JSON.parse(readFileSync(join(DATA, 'sp_pool.json'), 'utf8'));
assert.ok(Array.isArray(sp) && sp.length > 0, 'sp_pool 非空');
assert.ok(sp.some((x) => x.rarity === 'AKIE' || x.uid === 'AKIE_1000001'), '含 AKIE');
assert.ok(sp.some((x) => Number(x.fans) >= 10_000_000), '含 1000w+');

// ---------- 4. hydrateCard 语义 ----------
console.log('4) hydrateCard…');
const h1 = hydrateCard({ uid: 123, name: '张三', avatar: 'https://x/y.jpg', fans: 25000 }, '国创');
assert.strictEqual(h1.uid, '123', 'uid -> string');
assert.strictEqual(h1.category, '国创', '分区来自文件名');
assert.strictEqual(h1.rarity, 'N', 'fans 25000 -> N');
const h2 = hydrateCard({ uid: 1, name: 'A', avatar: '', fans: 600000 }, '音乐');
assert.strictEqual(h2.rarity, 'SSR', 'fans 60w -> SSR');
const h3 = hydrateCard({ uid: 'AKIE_1', name: 'Akie', avatar: '', fans: 1234567, rarity: 'AKIE' }, '音乐');
assert.strictEqual(h3.rarity, 'AKIE', '显式 rarity 优先');

console.log(`\n✅ DATA TESTS PASSED（${catalog.length} 分区 / ${total} 张卡）`);
