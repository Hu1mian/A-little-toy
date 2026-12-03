import assert from 'node:assert';

import { GAME_CONFIG } from '../js/config/game.js';
import { getRarity, isSSR, isUR } from '../js/config/rarity.js';
import { generateMockPool, buildMockDatabase } from '../js/data/mock-data.js';
import { buildBox, buildAllBoxes, assertBoxGuarantee } from '../js/core/box.js';
import { drawCards, getDrawnSet, getBoxRemaining } from '../js/core/gacha.js';
import { createStorage } from '../js/storage/storage.js';

function eq(actual, expected, msg) {
  assert.strictEqual(actual, expected, `${msg}（实际 ${actual}，期望 ${expected}）`);
}

// ---------- 1. 稀有度边界 ----------
console.log('1) 稀有度边界…');
const rarityCases = [
  [9_999, 'N'], [10_000, 'N'], [49_999, 'N'],
  [50_000, 'R'], [149_999, 'R'],
  [150_000, 'SR'], [499_999, 'SR'],
  [500_000, 'SSR'], [999_999, 'SSR'],
  [1_000_000, 'UR-9'], [1_999_999, 'UR-9'],
  [2_000_000, 'UR-8'],
  [9_000_000, 'UR-1'], [9_999_999, 'UR-1'],
  [10_000_000, 'SP'], [20_000_000, 'SP'],
];
for (const [fans, expected] of rarityCases) eq(getRarity(fans), expected, `fans=${fans}`);

// ---------- 2. Mock 数据 ----------
console.log('2) Mock 数据…');
const { catalog, poolsByName } = buildMockDatabase(1000, GAME_CONFIG.MOCK_SEED);
const pool = generateMockPool(1000, GAME_CONFIG.MOCK_SEED);
eq(pool.length, 1000, 'mock 池规模');
eq(new Set(pool.map((p) => p.uid)).size, 1000, 'mock uid 唯一');
assert.ok(pool.every((p) => p.rarity === getRarity(p.fans)), 'rarity 与 fans 一致');
assert.ok(pool.every((p) => catalog.some((c) => c.name === p.category)), '分区合法');
eq(catalog.length, 36, '36 个分区');

// ---------- 3. 卡盒生成 + 保底 ----------
console.log('3) 卡盒生成 + 保底…');
const boxes = buildAllBoxes(catalog, poolsByName);
eq(Object.keys(boxes).length, catalog.length, '每个分区一个卡盒');

const globalUids = new Set();
let spBoxes = 0;
for (const cat of catalog) {
  const box = boxes[cat.name];
  assert.ok(assertBoxGuarantee(box), `${cat.name} 保底不满足`);
  eq(box.cards.length, GAME_CONFIG.BOX_SIZE, `${cat.name} 应为 60 张`);
  for (const c of box.cards) {
    assert.ok(!globalUids.has(c.uid), `uid 全局唯一被破坏: ${c.uid}`);
    globalUids.add(c.uid);
    assert.strictEqual(c.category, cat.name, '卡牌分区与卡盒一致');
  }
  if (box.spIncluded) spBoxes++;
}
eq(globalUids.size, catalog.length * GAME_CONFIG.BOX_SIZE, '36×60 张 uid 全部唯一');
console.log(`   SP 卡盒数=${spBoxes}/${catalog.length}`);

// 单个卡盒保底（固定种子）
const singleRng = (() => { let s = 42; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; })();
const single = buildBox('音乐', pool, { rng: singleRng });
assert.ok(assertBoxGuarantee(single), '单卡盒保底不满足');

// rng=0 时 SP 必现
const forced = buildBox('音乐', pool, { rng: () => 0 });
assert.ok(forced.spIncluded, 'rng=0 时 SP 必现');
assert.ok(forced.cards.some((c) => c.rarity === 'SP'), '卡盒含 SP 卡');

// ---------- 4. 抽卡过滤 + 不放回 + 实时写回 ----------
console.log('4) 抽卡过滤 + 不放回…');
const st = createStorage();
const box = boxes['音乐'];

const r1 = drawCards(box, 10, st);
eq(r1.count, 10, '第一次抽 10 张');
eq(getDrawnSet(st).size, 10, '写入 10 个 uid');

const r2 = drawCards(box, 10, st);
eq(r2.count, 10, '第二次抽 10 张');
eq(getDrawnSet(st).size, 20, '写入 20 个 uid');
assert.ok(r2.cards.every((c) => !r1.cards.some((x) => x.uid === c.uid)), '不放回');
eq(getBoxRemaining(box, st).length, 40, '剩余 40 张');

const st2 = createStorage();
const all = [];
let last;
for (let i = 0; i < 6; i++) { last = drawCards(box, 10, st2); all.push(...last.cards); }
eq(all.length, 60, '抽满 60 张');
assert.ok(last.exhausted, '抽满后 exhausted');
const ssr = all.filter((c) => isSSR(c.rarity)).length;
const ur = all.filter((c) => isUR(c.rarity)).length;
assert.ok(ssr >= GAME_CONFIG.GUARANTEED_SSR, `60 抽 ≥5 SSR（实际 ${ssr}）`);
assert.ok(ur >= GAME_CONFIG.GUARANTEED_UR, `60 抽 ≥1 UR（实际 ${ur}）`);

const st3 = createStorage();
const drawnUids = box.cards.slice(0, 5).map((c) => c.uid);
st3.set('drawn_cards', drawnUids);
const r3 = drawCards(box, 60, st3);
assert.ok(r3.cards.every((c) => !drawnUids.includes(c.uid)), '已抽 UID 被过滤');
eq(r3.count, 55, '过滤 5 个后最多抽 55 张');

console.log('\n✅ ALL TESTS PASSED');
