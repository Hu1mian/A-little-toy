import assert from 'node:assert';

import { GAME_CONFIG } from '../js/config/game.js';
import { getRarity } from '../js/config/rarity.js';
import { generateMockPool } from '../js/data/mock-data.js';
import * as main from '../js/main.js';

function eq(actual, expected, msg) {
  assert.strictEqual(actual, expected, `${msg}（实际 ${actual}，期望 ${expected}）`);
}

// ---------- 1. 稀有度边界 ----------
console.log('1) 稀有度边界…');
const cases = [
  [9_999, 'N'], [10_000, 'N'], [49_999, 'N'],
  [50_000, 'R'], [149_999, 'R'],
  [150_000, 'SR'], [499_999, 'SR'],
  [500_000, 'SSR'], [999_999, 'SSR'],
  [1_000_000, 'UR-9'], [9_000_000, 'UR-1'], [9_999_999, 'UR-1'],
  [10_000_000, 'SP'], [20_000_000, 'SP'],
];
for (const [fans, expected] of cases) eq(getRarity(fans), expected, `fans=${fans}`);

// ---------- 2. 卡池 ----------
console.log('2) 卡池…');
const cards = generateMockPool(1000, GAME_CONFIG.MOCK_SEED);
eq(cards.length, 1000, '卡池规模');
eq(new Set(cards.map((c) => c.uid)).size, 1000, 'uid 唯一');

// ---------- 3. 抽卡（不放回） ----------
console.log('3) 抽卡…');
main.resetAll();
main.initGame({ cards, force: true });

const r1 = main.draw(10, { akieChance: 0 });
eq(r1.cards.length, 10, '抽 10 张');
eq(r1.total, 1000, '总数');
eq(r1.remaining, 990, '剩余');

const r2 = main.draw(10, { akieChance: 0 });
assert.ok(r2.cards.every((c) => !r1.cards.some((x) => x.uid === c.uid)), '不放回');
eq(main.getAllOwnedCards().length, 20, '图鉴 20 张');

// ---------- 4. 删除 ----------
console.log('4) 删除…');
main.deleteCard(r1.cards[0].uid);
eq(main.getAllOwnedCards().length, 19, '删除后图鉴 19');
eq(main.getStatus().drawnCount, 19, 'drawn_cards 同步移除');

// ---------- 5. AKIE 彩蛋 ----------
console.log('5) AKIE 彩蛋…');
main.resetAll();
main.initGame({ cards, force: true });
const ra = main.draw(1, { akieChance: 1 });
assert.ok(ra.akieDrawn, 'akieDrawn');
assert.ok(ra.cards.some((c) => c.rarity === 'AKIE'), '含 AKIE');
const ra2 = main.draw(1, { akieChance: 1 });
assert.ok(!ra2.akieDrawn, 'AKIE 已拥有不再掉落');

// ---------- 6. 抽空 ----------
console.log('6) 抽空…');
main.resetAll();
main.initGame({ cards, force: true });
const big = main.draw(1000, { akieChance: 0 });
eq(big.count, 1000, '抽满');
assert.ok(big.exhausted, '抽空标记');
const empty = main.draw(1, { akieChance: 0 });
eq(empty.cards.length, 0, '抽空后无卡');

console.log('\n✅ ALL TESTS PASSED');
