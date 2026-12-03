import assert from 'node:assert';

import * as main from '../js/main.js';
import { buildMockDatabase } from '../js/data/mock-data.js';
import { filterAndSortCards, rarityGroup } from '../js/core/codex.js';

function eq(actual, expected, msg) {
  assert.strictEqual(actual, expected, `${msg}（实际 ${actual}，期望 ${expected}）`);
}

const { catalog, poolsByName } = buildMockDatabase();
const cat = '音乐';

// ---------- 1. 初始化 + 抽满 60 ----------
console.log('1) 初始化 + 抽满 60…');
main.initGame({ catalog, pools: poolsByName, force: true });

const drawn = [];
let last;
for (let i = 0; i < 6; i++) {
  last = main.draw(cat, 10, { akieChance: 0 }); // 关闭 AKIE 彩蛋，保证确定性
  drawn.push(...last.cards);
}
eq(drawn.length, 60, '抽满 60 张');
assert.ok(last.exhausted, '抽满后 exhausted');
eq(new Set(drawn.map((c) => c.uid)).size, 60, '60 张 uid 不重复');

// ---------- 2. 图鉴加载 ----------
console.log('2) 图鉴加载…');
let owned = main.getAllOwnedCards();
eq(owned.length, 60, '图鉴 60 张');
assert.ok(owned.every((c) => c.rarity && c.name), '图鉴卡片含完整数据');

// ---------- 3. 排序 / 过滤（纯函数） ----------
console.log('3) 排序 / 过滤…');
const mk = (rarity, category, fans, name) => ({ uid: name, name, avatar: '', fans, category, rarity });
const sample = [
  mk('N', '音乐', 10000, 'n1'),
  mk('UR-9', '音乐', 1000000, 'ur9'),
  mk('SP', '游戏', 15000000, 'sp1'),
  mk('AKIE', '音乐', 1234567, 'akie'),
  mk('SSR', '游戏', 800000, 'ssr1'),
  mk('R', '音乐', 60000, 'r1'),
];
const sorted = filterAndSortCards(sample, { sort: 'rarity' });
eq(sorted.map((c) => c.rarity).join(','), 'SP,AKIE,UR-9,SSR,R,N', '稀有度排序 SP>AKIE>UR>SSR>R>N');
eq(filterAndSortCards(sample, { category: '音乐' }).length, 4, '按分区过滤');
eq(filterAndSortCards(sample, { rarity: 'UR' }).length, 1, '按 UR 过滤（UR-9 归并）');
eq(rarityGroup('UR-9'), 'UR', 'UR-9 归并为 UR');

// ---------- 4. 删除卡片 ----------
console.log('4) 删除卡片…');
const target = drawn[0];
main.deleteCard(target.uid);
owned = main.getAllOwnedCards();
assert.ok(!owned.some((c) => c.uid === target.uid), '删除后图鉴不含该卡');
eq(owned.length, 59, '图鉴剩 59 张');
const st = main.getStatus();
eq(st.boxes[cat].remaining, 1, '删除后剩余 +1（可再次抽到）');

// ---------- 5. 开启新卡盒 ----------
console.log('5) 开启新卡盒…');
const oldUids = new Set(drawn.map((c) => c.uid));
const newBox = main.resetBox(cat);
eq(newBox.cards.length, 60, '新卡盒 60 张');
assert.ok(
  newBox.cards.every((c) => !oldUids.has(c.uid) || c.uid === target.uid),
  '新卡盒不含旧卡（刚删除的除外）',
);
const ssr = newBox.cards.filter((c) => c.rarity === 'SSR').length;
const ur = newBox.cards.filter((c) => c.rarity && c.rarity.startsWith('UR')).length;
assert.ok(ssr >= 5 && ur >= 1, `新卡盒保底（SSR=${ssr}, UR=${ur}）`);

// ---------- 6. 新卡盒可抽满 ----------
console.log('6) 新卡盒可抽满 60…');
const r = main.draw(cat, 60, { akieChance: 0 });
eq(r.count, 60, '新卡盒 60 张全部可抽');
assert.ok(r.exhausted, '再次抽满');

console.log('\n✅ PHASE 3 TESTS PASSED');
