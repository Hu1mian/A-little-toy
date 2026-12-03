import {
  initGame, draw, getStatus, getAllOwnedCards, deleteCard, restartGame, getCategories,
} from './main.js';
import { loadDatabase } from './data/datastore.js';
import { buildCardNode } from './render.js';
import { filterAndSortCards } from './core/codex.js';
import { playTear, playReveal, playRareFanfare } from './utils/audio.js';

const $ = (id) => document.getElementById(id);

const codexState = { rarity: 'all', category: 'all', sort: 'rarity' };
let drawing = false;
let revealTimer = null;
let pendingCards = null;

/* ============================================================
   加载 / 错误 / 欢迎
   ============================================================ */
function showLoading(msg) {
  $('loading').classList.remove('hidden');
  $('loading-text').textContent = msg || '正在连接 B站数据中心…';
}
function hideLoading() { $('loading').classList.add('hidden'); }

function esc(s) {
  return String(s).replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
}
function showError(title, lines) {
  $('error-title').textContent = title;
  $('error-body').innerHTML = lines.map((l) => `<p>${esc(l)}</p>`).join('');
  $('error-modal').classList.remove('hidden');
}
function hideError() { $('error-modal').classList.add('hidden'); }

function showWelcome() { $('welcome').classList.remove('hidden'); }
function hideWelcome() { $('welcome').classList.add('hidden'); }

/* ============================================================
   状态
   ============================================================ */
function renderStatus() {
  const s = getStatus();
  $('drawn-count').textContent = s.drawnCount;
  $('total-count').textContent = s.total;
  $('progress-fill').style.width = s.total ? `${(s.drawnCount / s.total) * 100}%` : '0%';
}

/* ============================================================
   图鉴
   ============================================================ */
function renderCodex() {
  const cards = filterAndSortCards(getAllOwnedCards(), codexState);
  $('codex-count').textContent = cards.length;
  const grid = $('codex-grid');
  grid.innerHTML = '';
  if (!cards.length) {
    grid.innerHTML = '<p class="muted codex-empty">还没有抽到卡片，点上方按钮开包吧～</p>';
    return;
  }
  for (const c of cards) {
    grid.appendChild(buildCardNode(c, { deletable: true, onDelete: handleDelete }));
  }
}

function handleDelete(card) {
  const ok = window.confirm(`确定删除「${card.name}」？\n\n将从图鉴与 drawn_cards 中移除，之后可再次抽到。`);
  if (!ok) return;
  deleteCard(card.uid);
  renderCodex();
  renderStatus();
}

/* ============================================================
   拆包流程（开包动画 + 节流降速）
   ============================================================ */
function setDrawEnabled(on) {
  $('btn-draw-1').disabled = !on;
  $('btn-draw-10').disabled = !on;
}
function finishDraw() {
  drawing = false;
  setDrawEnabled(true);
}

// 单一卡池，固定用紫蓝渐变（laplace 风格）
function packColors() {
  return { c: 'hsl(258, 72%, 52%)', d: 'hsl(258, 70%, 26%)', glow: 'hsla(258, 90%, 62%, .4)' };
}

function showPack(cards) {
  pendingCards = cards;
  const colors = packColors();
  const pack = $('pack');
  pack.style.setProperty('--pack-color', colors.c);
  pack.style.setProperty('--pack-color-dark', colors.d);
  pack.style.setProperty('--pack-glow', colors.glow);
  $('pack-count').textContent = cards.length > 1 ? `×${cards.length}` : '';
  pack.classList.remove('pack--tearing');
  $('pack-overlay').classList.remove('hidden');
}

function onPackTear() {
  const pack = $('pack');
  if (pack.classList.contains('pack--tearing')) return;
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
  renderStatus();
  renderCodex();

  let best = null;
  let bestRank = 0;
  for (const c of cards) {
    const rk = rarityWeight(c.rarity);
    if (rk > bestRank) { bestRank = rk; best = c; }
  }

  const revealTime = cards.length * 110 + 520;
  if (best && bestRank >= 2) {
    setTimeout(() => showSlowMo(best), revealTime); // UR/SP/AKIE 慢动作特写
  } else if (best && bestRank === 1) {
    setTimeout(() => { playRareEffect(cards); finishDraw(); }, revealTime); // SSR 全屏闪光
  } else {
    finishDraw();
  }
}

function showSlowMo(card) {
  $('reveal-glow').style.setProperty('--glow-color', glowColor(card.rarity));
  $('reveal-card').replaceChildren(buildCardNode(card));
  $('reveal-modal').classList.remove('hidden');
  playRareEffect([card]);
  playRareFanfare(card.rarity);
  revealTimer = setTimeout(dismissReveal, 2800);
}
function dismissReveal() {
  clearTimeout(revealTimer);
  $('reveal-modal').classList.add('hidden');
  $('reveal-card').replaceChildren();
  finishDraw();
}

function playRareEffect(cards) {
  let best = null;
  let bestRank = 0;
  for (const c of cards) {
    const rk = rarityWeight(c.rarity);
    if (rk > bestRank) { bestRank = rk; best = c.rarity; }
  }
  if (!best) return;
  const kind = best === 'AKIE' ? 'akie' : best === 'SP' ? 'sp' : best.startsWith('UR') ? 'ur' : 'ssr';
  const fx = $('fx');
  fx.className = `fx fx--${kind}`;
  fx.innerHTML = `<div class="fx-flash"></div><div class="fx-label">${best}</div>`;
  clearTimeout(fx._timer);
  fx._timer = setTimeout(() => { fx.className = 'fx hidden'; fx.innerHTML = ''; }, 1500);
}

function doDraw(count) {
  if (drawing) return; // 节流：上一次开包未结束
  const result = draw(count);
  if (!result.cards.length) {
    $('draw-result').innerHTML = '<p class="muted codex-empty">卡池已抽空，点「重置」可重新开始。</p>';
    renderStatus();
    return;
  }
  drawing = true;
  setDrawEnabled(false);
  $('draw-result').innerHTML = '';
  showPack(result.cards);
}

/* ============================================================
   筛选 / 重置 / 启动
   ============================================================ */
function populateFilters() {
  const sel = $('filter-category');
  sel.innerHTML = '<option value="all">全部</option>';
  for (const cat of getCategories()) {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    sel.appendChild(opt);
  }
}

function reset() {
  const init = restartGame();
  renderStatus();
  renderCodex();
  if (init && init.fresh) showWelcome();
}

async function boot() {
  showLoading('正在连接 B站数据中心…');
  let db;
  try {
    db = await loadDatabase({ onProgress: (m) => { $('loading-text').textContent = m; } });
  } catch (e) {
    hideLoading();
    showError('无法加载本地数据', [e.message, '请确认仓库根目录存在 /data/categories.json 与各分区 JSON 文件。']);
    return;
  }
  if (db.failures && db.failures.length) {
    showError('部分分区加载失败', [
      ...db.failures.map((f) => `【${f.name}】pool_${f.id}.json —— ${f.message}`),
      '其余卡池可正常抽卡。',
    ]);
  }
  const init = initGame({ cards: db.cards });
  hideLoading();
  if (init.fresh) showWelcome();
  populateFilters();
  renderStatus();
  renderCodex();
}

/* ============================================================
   事件绑定
   ============================================================ */
$('btn-draw-1').addEventListener('click', () => doDraw(1));
$('btn-draw-10').addEventListener('click', () => doDraw(10));
$('btn-codex').addEventListener('click', () => $('codex').scrollIntoView({ behavior: 'smooth' }));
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
