import { getRarity } from '../config/rarity.js';

/**
 * 卡牌对象工厂。
 * 卡牌结构：{ uid, name, avatar, fans, category, rarity }
 *
 * @param {Object} param
 * @param {string|number} param.uid      唯一标识（对应 B站 mid）
 * @param {string}        param.name     UP主昵称
 * @param {string}        param.avatar   头像 URL
 * @param {number}        param.fans     粉丝数
 * @param {string}        param.category 分区
 * @param {string}        [param.rarity] 稀有度；缺省时由粉丝数推导
 */
export function createCard({ uid, name, avatar, fans, category, rarity } = {}) {
  return {
    uid: String(uid),
    name: String(name ?? ''),
    avatar: String(avatar ?? ''),
    fans: Number(fans) || 0,
    category: String(category ?? ''),
    rarity: rarity ?? getRarity(fans),
  };
}

/** 校验卡牌字段是否完整合法 */
export function isCardValid(card) {
  return !!card
    && typeof card.uid === 'string' && card.uid.length > 0
    && typeof card.name === 'string' && card.name.length > 0
    && typeof card.avatar === 'string'
    && Number.isFinite(Number(card.fans))
    && typeof card.category === 'string' && card.category.length > 0
    && typeof card.rarity === 'string' && card.rarity.length > 0;
}
