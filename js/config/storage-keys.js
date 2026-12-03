/**
 * LocalStorage 键名常量。
 * 统一管理，避免魔法字符串散落各处。
 */
export const STORAGE_KEYS = {
  /** 新用户判断：存在则说明已完成首次初始化 */
  INIT_FLAG: 'bili_gacha_initialized_v1',
  /** 全局 UP主 池（1000 mock + 按需合成） */
  POOL: 'bili_gacha_pool',
  /** 各分区卡盒（36 个分区，每个 60 张） */
  BOXES: 'bili_gacha_boxes',
  /** 已抽取卡池：已抽中的 UID 数组（需求指定 key） */
  DRAWN: 'drawn_cards',
  /** 图鉴：已拥有卡牌的完整数据（跨卡盒重置持久保存） */
  CODEX: 'bili_gacha_codex',
  /** 数据版本号 */
  VERSION: 'bili_gacha_version',
};

export const DATA_VERSION = 1;
