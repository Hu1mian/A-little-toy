import {
  initGame, draw, getStatus, getOwnedCards, getAllOwnedCards, deleteCard, resetBox,
  restartGame, getCatalog,
} from './main.js';
import { loadDatabase } from './data/datastore.js';
import { buildCardNode, buildBoxTile } from './render.js';
import { filterAndSortCards } from './core/codex.js';
import { playTear, playReveal, playRareFanfare } from './utils/audio.js';

const $ = (id) => document.getElementById(id);

let currentCategory = null; // { id, name, icon }
const codexState = { rarity: 'all', category: 'all', sort: 'rarity' };
const VIEWS = ['boxes', 'draw', 'codex'];

let drawing = false;   // 拆包动画进行中（限速：不允许连抽）
let revealTimer = null;

/* ============================================================
   视图切换
   ============================================================ */
function switchView(name) {
  for (const v of VIEWS) $('view-' + v).classList.toggle('hidden', v !== name);
  $('btn-back').classList.toggle('hidden', name === 'boxes');
}

/* ============================================================
   加载 / 错误 / 欢迎
   ============================================================ */
function showLoading(msg) {
  $('loading').classList.remove('hidden');
  $('loading-text').textContent = msg || '正在连接 B站数据中心…';
}
function hideLoading() { $('loading').classList.add('hidden'); }

function showError(title, lines) {
  $('error-title').textContent = title;
  $('error-body').innerHTML = lines
    .map((l) => `<p>${String(l).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}</p>`)
    .join('');
  $('error-modal').classList.remove('hidden');
}
function hideError() { $('error-modal').classList.add('hidden'); }

function showWelcome() { $('welcome').classList.remove('hidden'); }
function hideWelcome() { $('welcome').classList.add('hidden'); }

/* ============================================================
   卡盒选择视图
   ============================================================ */
function renderBoxes() {
  const s = getStatus();
  const grid = $('box-grid');
  grid.innerHTML = '';
  for (const cat of s.catalog) {
    const b = s.boxes[cat.name] || { total: 0, remaining: 0 };
    const tile = buildBoxTile(cat, b);
    tile.addEventListener('click', () => openCategory(cat));
    grid.appendChild(tile);
  }
}

/* ============================================================
   抽卡视图
   ============================================================ */
function openCategory(cat) {
  currentCategory = cat;
  $('draw-category').textContent = `${cat.name} 卡盒`;
  $('draw-result').innerHTML = '';
  switchView('draw');
  renderDrawPage();
}

function updateProgress() {
  if (!currentCategory) return;
  const b = getStatus().boxes[currentCategory.name];
  if (!b) return;
  $('progress-text').textContent = `剩余 ${b.remaining}/${b.total}`;
  $('progress-fill').style.width = b.total ? `${(b.remaining / b.total) * 100}%` : '0%';
  $('btn-new-box').classList.toggle('hidden', b.remaining !== 0);
}

function updateOwned() {
  if (!currentCategory) return;
  const owned = getOwnedCards(currentCategory.name);
  const el = $('owned-cards');
  el.innerHTML = '';
  $('owned-count').textContent = owned.length;
  if (!owned.length) {
    el.innerHTML = '<p class="muted codex-empty">尚未抽到卡牌</p>';
    return;
  }
  owned.forEach((c) => el.appendChild(buildCardNode(c)));
}

function renderDrawPage() {
  updateProgress();
  updateOwned();
}

function setDrawEnabled(on) {
  $('btn-draw-1').disabled = !on;
  $('btn-draw-10').disabled = !on;
}

function finishDraw() {
  drawing = false;
  setDrawEnabled(true);
}

/* ---------- 分区专属卡包配色（按 id 哈希成色相） ---------- */
function packColors(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  return {
    c: `hsl(${hue}, 72%, 52%)`,
    d: `hsl(${hue}, 70%, 26%)`,
    glow: `hsla(${hue}, 90%, 62%, .4)`,
  };
}

/* ---------- 拆包流程 ---------- */
let pendingCards = null;

function showPack(cat, cards) {
  pendingCards = cards;
  const colors = packColors(cat.id);
  const pack = $('pack');
  pack.style.setProperty('--pack-color', colors.c);
  pack.style.setProperty('--pack-color-dark', colors.d);
  pack.style.setProperty('--pack-glow', colors.glow);
  $('pack-icon').textContent = cat.icon || '🎴';
  $('pack-count').textContent = cards.length > 1 ? `×${cards.length}` : '';
  pack.classList.remove('pack--tearing');
  $('pack-overlay').classList.remove('hidden');
}

function onPackTear() {
  const pack = $('pack');
  if (pack.classList.contains('pack--tearing')) return; // 防止重复点击
  playTear();
  pack.classList.add('pack--tearing');
  setTimeout(() => {
    $('pack-overlay').classList.add('hidden');
    const cards = pendingCards || [];
    pendingCards = null;
    revealCards(cards);
  }, 620);
}

function rarityWeight(r) {
  if (r === 'AKIE') return 4;
  if (r === 'SP') return 3;
  if (typeof r === 'string' && r.startsWith('UR')) return 2;
  if (r === 'SSR') return 1;
  return 0;
}

function glowColor(r) {
  if (r === 'AKIE') return 'rgba(255, 213, 74, .6)';
  if (r === 'SP') return 'rgba(230, 69, 255, .6)';
  return 'rgba(255, 80, 70, .55)'; // UR
}

function revealCards(cards) {
  const el = $('draw-result');
  el.innerHTML = '';
  cards.forEach((c, i) => el.appendChild(buildCardNode(c, { flip: true, delay: i * 110 })));
  cards.forEach((c, i) => setTimeout(() => playReveal(), 110 * i + 220));
  renderDrawPage();

  // 找本次最高稀有度
  let best = null;
  let bestRank = 0;
  for (const c of cards) {
    const rk = rarityWeight(c.rarity);
    if (rk > bestRank) { bestRank = rk; best = c; }
  }

  const revealTime = cards.length * 110 + 520;

  if (best && bestRank >= 2) {
    // UR / SP / AKIE：慢动作特写 + 专属音效
    setTimeout(() => showSlowMo(best), revealTime);
  } else if (best && bestRank === 1) {
    // SSR：仅全屏闪光
    setTimeout(() => { playRareEffect(cards); finishDraw(); }, revealTime);
  } else {
    finishDraw();
  }
}

function showSlowMo(card) {
  $('reveal-glow').style.setProperty('--glow-color', glowColor(card.rarity));
  $('reveal-card').replaceChildren(buildCardNode(card));
  $('reveal-modal').classList.remove('hidden');
  playRareEffect([card]); // 全屏闪光 + 稀有度大字
  playRareFanfare(card.rarity); // 专属音效
  revealTimer = setTimeout(dismissReveal, 2800);
}

function dismissReveal() {
  clearTimeout(revealTimer);
  $('reveal-modal').classList.add('hidden');
  $('reveal-card').replaceChildren();
  finishDraw();
}

function doDraw(count) {
  if (drawing) return; // 限速：上一次拆包未结束
  if (!currentCategory) return;

  const result = draw(currentCategory.name, count);
  if (result.error) {
    $('draw-result').innerHTML = `<p class="muted">${result.error}</p>`;
    return;
  }
  if (!result.cards.length) {
    $('draw-result').innerHTML = '<p class="muted codex-empty">该卡盒已抽空，点「开启新卡盒」重新开局。</p>';
    renderDrawPage();
    return;
  }

  drawing = true;
  setDrawEnabled(false);
  $('draw-result').innerHTML = '';
  showPack(currentCategory, result.cards); // 先出卡包，等用户撕开
}

/* ---------- 全屏闪光（复用原有 fx 层） ---------- */
function playRareEffect(cards) {
  let best = null;
  let bestRank = 0;
  for (const c of cards) {
    const rk = rarityWeight(c.rarity);
    if (rk > bestRank) { bestRank = rk; best = c.rarity; }
  }
  if (!best) return;

  const kind = best === 'AKIE' ? 'akie'
    : best === 'SP' ? 'sp'
      : best.startsWith('UR') ? 'ur' : 'ssr';

  const fx = $('fx');
  fx.className = `fx fx--${kind}`;
  fx.innerHTML = `<div class="fx-flash"></div><div class="fx-label">${best}</div>`;
  clearTimeout(fx._timer);
  fx._timer = setTimeout(() => {
    fx.className = 'fx hidden';
    fx.innerHTML = '';
  }, 1500);
}

function openNewBox() {
  if (!currentCategory) return;
  resetBox(currentCategory.name);
  $('draw-result').innerHTML = '<p class="muted codex-empty">新卡盒已生成，开始抽卡吧！</p>';
  renderDrawPage();
}

/* ============================================================
   图鉴视图
   ============================================================ */
function populateCategoryFilter() {
  const sel = $('filter-category');
  if (!sel) return;
  sel.innerHTML = '<option value="all">全部</option>';
  for (const cat of getCatalog()) {
    const opt = document.createElement('option');
    opt.value = cat.name;
    opt.textContent = cat.name;
    sel.appendChild(opt);
  }
}

function openCodex() {
  switchView('codex');
  renderCodex();
}

function renderCodex() {
  const cards = filterAndSortCards(getAllOwnedCards(), codexState);
  $('codex-count').textContent = `共 ${cards.length} 张`;

  const grid = $('codex-grid');
  grid.innerHTML = '';
  if (!cards.length) {
    grid.innerHTML = '<p class="muted codex-empty">暂无符合条件的卡片，去抽卡吧～</p>';
    return;
  }
  for (const c of cards) {
    grid.appendChild(buildCardNode(c, {
      deletable: true,
      onDelete: (card) => handleDelete(card),
    }));
  }
}

function handleDelete(card) {
  const ok = window.confirm(
    `确定删除「${card.name}」？\n\n将从图鉴与 drawn_cards 中移除该 UID，之后抽卡 / 重置卡盒可再次抽到。`,
  );
  if (!ok) return;
  deleteCard(card.uid);
  renderCodex();
  renderBoxes();
}

/* ============================================================
   全局
   ============================================================ */
function backToBoxes() {
  currentCategory = null;
  switchView('boxes');
  renderBoxes();
}

function reset() {
  const init = restartGame();
  currentCategory = null;
  backToBoxes();
  if (init && init.fresh) showWelcome();
}

/* ============================================================
   启动
   ============================================================ */
async function boot() {
  showLoading('正在连接 B站数据中心…');

  let db;
  try {
    db = await loadDatabase({ onProgress: (msg) => { $('loading-text').textContent = msg; } });
  } catch (e) {
    hideLoading();
    showError('无法加载本地数据', [
      e.message,
      '请确认仓库根目录下存在 /data/categories.json 与各分区 pool_<id>.json 文件。',
    ]);
    return;
  }

  if (db.failures && db.failures.length) {
    showError('部分分区加载失败', [
      ...db.failures.map((f) => `【${f.name}】pool_${f.id}.json —— ${f.message}`),
      '其余分区可正常抽卡；可检查 /data/ 目录后刷新重试。',
    ]);
  }

  const init = initGame({ catalog: db.catalog, pools: db.poolsByName });
  hideLoading();

  if (init.error) {
    showError('初始化失败', [init.error]);
    return;
  }
  if (init.fresh) showWelcome();

  populateCategoryFilter();
  renderBoxes();
}

/* ============================================================
   事件绑定
   ============================================================ */
$('btn-draw-1').addEventListener('click', () => doDraw(1));
$('btn-draw-10').addEventListener('click', () => doDraw(10));
$('btn-new-box').addEventListener('click', openNewBox);
$('btn-codex').addEventListener('click', openCodex);
$('btn-back').addEventListener('click', backToBoxes);
$('btn-reset').addEventListener('click', reset);

$('btn-welcome-ok').addEventListener('click', hideWelcome);
$('welcome').addEventListener('click', (e) => { if (e.target.id === 'welcome') hideWelcome(); });

$('btn-error-ok').addEventListener('click', hideError);
$('error-modal').addEventListener('click', (e) => { if (e.target.id === 'error-modal') hideError(); });

$('pack-overlay').addEventListener('click', onPackTear);
$('reveal-modal').addEventListener('click', dismissReveal);

$('filter-rarity').addEventListener('change', (e) => { codexState.rarity = e.target.value; renderCodex(); });
$('filter-category').addEventListener('change', (e) => { codexState.category = e.target.value; renderCodex(); });
$('sort-mode').addEventListener('change', (e) => { codexState.sort = e.target.value; renderCodex(); });

boot();
