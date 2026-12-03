/**
 * 游戏级配置。
 * v2：单一真实卡池，取消分区卡盒；抽卡为等概率随机，不再合成虚构角色。
 */
export const GAME_CONFIG = {
  /** AKIE 彩蛋：每张「抽出卡」独立概率（0.001% = 0.00001），额外掉落 Akie秋绘 */
  AKIE_DRAW_CHANCE: 0.00001,

  /** mock 数据规模（仅测试用，不进入 /data 数据库） */
  MOCK_POOL_SIZE: 1000,
  /** mock 随机种子 */
  MOCK_SEED: 20240901,
};
