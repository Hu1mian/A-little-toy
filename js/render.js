import { getRarityMeta } from './config/rarity.js';
import { formatFans } from './utils/format.js';

/** HTML 转义 */
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/** 稀有度 -> 卡牌修饰类 */
export function cardClass(rarity) {
  if (rarity === 'AKIE') return 'card--akie';
  if (rarity === 'SP') return 'card--sp';
  if (typeof rarity === 'string' && rarity.startsWith('UR')) return 'card--ur';
  if (rarity === 'SSR') return 'card--ssr';
  if (rarity === 'SR') return 'card--sr';
  if (rarity === 'R') return 'card--r';
  return 'card--n';
}

/**
 * 把卡牌数据渲染成竖版卡牌 DOM。
 * @param {Object} card {uid,name,avatar,fans,category,rarity}
 * @param {Object} [opts] { flip, delay, deletable, onDelete }
 */
export function buildCardNode(card, {
  flip = false, delay = 0, deletable = false, onDelete = null,
} = {}) {
  const meta = getRarityMeta(card.rarity);
  const badgeColor = card.rarity === 'AKIE' ? '#fbbf24' : meta.color;

  const el = document.createElement('article');
  el.className = 'card ' + cardClass(card.rarity) + (flip ? ' card--reveal' : '');
  el.style.setProperty('--rarity-color', meta.color);
  if (delay) el.style.animationDelay = `${delay}ms`;

  const holo = (card.rarity === 'SP' || card.rarity === 'AKIE')
    ? '<div class="holo" aria-hidden="true"></div><div class="shine" aria-hidden="true"></div>'
    : '';
  const delBtn = deletable
    ? '<button type="button" class="card-del" title="删除这张卡">🗑 删除</button>'
    : '';

  el.innerHTML = `
    <div class="card-frame">
      <div class="card-art"><img src="${esc(card.avatar)}" alt="${esc(card.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" /></div>
      <h3 class="card-name" title="${esc(card.name)}">${esc(card.name)}</h3>
      <div class="card-meta">
        <span class="uid">UID ${esc(card.uid)}</span>
        <span class="fans">👥 ${esc(formatFans(card.fans))}</span>
      </div>
      <div class="card-tag">${esc(card.category)}</div>
      <a class="card-link" href="https://space.bilibili.com/${esc(card.uid)}" target="_blank" rel="noopener noreferrer">进入主页 ↗</a>
      ${delBtn}
    </div>
    ${holo}
    <span class="badge" style="background:${badgeColor};${card.rarity === 'AKIE' ? 'color:#111827;' : ''}">${esc(card.rarity)}</span>
  `;

  // 头像 404 兜底：渐变圆 + 首字
  const img = el.querySelector('.card-art img');
  if (img) {
    img.addEventListener('error', () => {
      img.style.visibility = 'hidden';
      const art = el.querySelector('.card-art');
      if (art) {
        art.classList.add('card-art--fallback');
        art.dataset.initial = String(card.name || '?').charAt(0);
      }
    }, { once: true });
  }

  if (deletable && typeof onDelete === 'function') {
    const btn = el.querySelector('.card-del');
    if (btn) {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onDelete(card);
      });
    }
  }

  return el;
}
