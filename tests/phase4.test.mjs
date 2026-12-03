import assert from 'node:assert';

import { GAME_CONFIG } from '../js/config/game.js';
import { generateMockPool, buildMockDatabase } from '../js/data/mock-data.js';
import * as main from '../js/main.js';

function eq(actual, expected, msg) {
  assert.strictEqual(actual, expected, `${msg}（实际 ${actual}，期望 ${expected}）`);
}

// ---------- 1. 头像使用 URL（非 Base64） ----------
console.log('1) 头像使用 B站 图片 URL…');
const pool = generateMockPool(5);
for (const up of pool) {
  assert.ok(up.avatar.startsWith('https://i0.hdslb.com/'), '头像是 B站 CDN URL');
  assert.ok(up.avatar.includes('@100w_100h.webp'), '带尺寸参数');
  assert.ok(!up.avatar.startsWith('data:'), '不是 Base64');
}

// ---------- 2. AKIE 抽卡彩蛋 ----------
console.log('2) AKIE 抽卡彩蛋…');
const { catalog, poolsByName } = buildMockDatabase();
main.initGame({ catalog, pools: poolsByName, force: true });

const r = main.draw('音乐', 1, { akieChance: 1 });
assert.ok(r.akieDrawn, 'akieDrawn=true');
assert.ok(r.cards.some((c) => c.rarity === 'AKIE'), '结果含 AKIE');
eq(r.cards.length, 2, '1 普通 + 1 AKIE');
eq(r.count, 2, 'count = 实际卡数');

const r2 = main.draw('音乐', 1, { akieChance: 1 });
assert.ok(!r2.akieDrawn, 'AKIE 已拥有则不再掉落');
assert.ok(!r2.cards.some((c) => c.rarity === 'AKIE'), '第二次不含 AKIE');
assert.ok(main.getAllOwnedCards().some((c) => c.rarity === 'AKIE'), 'AKIE 已进入图鉴');

// ---------- 3. AKIE 概率 ----------
console.log('3) AKIE 概率…');
eq(GAME_CONFIG.AKIE_DRAW_CHANCE, 0.00001, '0.001%');

// ---------- 4. 性能 / 存储 ----------
console.log('4) 性能 / 存储…');
eq(Object.keys(main.getStatus().boxes).length, 36, '36 个卡盒');
const usage = main.getStorageUsage();
assert.ok(usage > 0, '有存储占用');
assert.ok(usage < 5 * 1024 * 1024, `存储 < 5MB（实际 ${(usage / 1024 / 1024).toFixed(2)} MB）`);
const again = main.initGame({ catalog, pools: poolsByName });
eq(again.fresh, false, '二次进入 fresh=false');

// ---------- 5. 首次访问 ----------
console.log('5) 首次访问判定…');
main.resetAll();
const first = main.initGame({ catalog, pools: poolsByName, force: true });
eq(first.fresh, true, '首次初始化 fresh=true');
const second = main.initGame({ catalog, pools: poolsByName });
eq(second.fresh, false, '再次进入 fresh=false');

console.log('\n✅ PHASE 4 TESTS PASSED');
