/**
 * LocalStorage 键名常量。
 * v2：取消分区卡盒机制，改为单一真实卡池；用新的初始化标记，旧版假数据会被自动清掉。
 */
export const STORAGE_KEYS = {
  /** 新用户判断（v2 标记，旧版 v1 数据不再沿用） */
  INIT_FLAG: 'bili_gacha_initialized_v2',
  /** 已抽卡池：已抽中的 UID 数组 */
  DRAWN: 'drawn_cards',
  /** 图鉴：已拥有卡牌完整数据（仅真实 UP主） */
  CODEX: 'bili_gacha_codex',
  /** 数据版本号 */
  VERSION: 'bili_gacha_version',
  /** 旧版遗留键（仅用于清理，不再写入） */
  BOXES: 'bili_gacha_boxes',
  POOL: 'bili_gacha_pool',
};

export const DATA_VERSION = 2;
