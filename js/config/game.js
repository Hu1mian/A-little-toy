/**
 * 游戏级配置：卡盒规模、保底数量、特殊卡概率等。
 */
export const GAME_CONFIG = {
  /** 每个卡盒的张数 */
  BOX_SIZE: 60,
  /** 每个卡盒必须包含的 SSR 数量（保底） */
  GUARANTEED_SSR: 5,
  /** 每个卡盒必须包含的 UR 数量（保底） */
  GUARANTEED_UR: 1,

  /** 每个卡盒随机出现 1 张 SP 的概率 */
  SP_CHANCE: 0.06,

  /**
   * AKIE 彩蛋：每张「抽出卡」独立概率（0.001% = 0.00001）。
   * 不占用卡盒名额，抽中即额外掉落 Akie秋绘；全局仅一张。
   */
  AKIE_DRAW_CHANCE: 0.00001,

  /**
   * 保底之外的填充卡稀有度权重（用于合成时取样）。
   * 保底 5 SSR + 1 UR 之外的 54 张，主要由 N/R/SR 构成。
   */
  FILLER_WEIGHTS: [
    { value: 'N',  weight: 55 },
    { value: 'R',  weight: 28 },
    { value: 'SR', weight: 17 },
  ],

  /** mock 种子池规模（需求：模拟 1000 个 UP主） */
  MOCK_POOL_SIZE: 1000,
  /** mock 数据随机种子（可复现） */
  MOCK_SEED: 20240901,
};
