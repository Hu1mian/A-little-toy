/**
 * B站分区目录（静态清单 / 种子）。
 *
 * 用途：
 *  1. 生成 /data/categories.json 的种子数据；
 *  2. mock 数据与测试的兜底数据；
 *  3. fetch_data.js 的分区映射参考。
 *
 * 线上运行时以 `fetch('./data/categories.json')` 的结果为准。
 * 字段：id（英文短 ID，用于文件名 pool_<id>.json）、name（中文分区名）、icon（emoji）。
 */
export const CATEGORIES = [
  { id: 'fanju', name: '番剧', icon: '📺' },
  { id: 'guochuang', name: '国创', icon: '🏮' },
  { id: 'jilupian', name: '纪录片', icon: '🎬' },
  { id: 'dianying', name: '电影', icon: '🎞️' },
  { id: 'dianshiju', name: '电视剧', icon: '📺' },
  { id: 'zongyi', name: '综艺', icon: '🎤' },
  { id: 'yingshi', name: '影视', icon: '🎥' },
  { id: 'yule', name: '娱乐', icon: '🎉' },
  { id: 'yinyue', name: '音乐', icon: '🎵' },
  { id: 'wudao', name: '舞蹈', icon: '💃' },
  { id: 'donghua', name: '动画', icon: '✏️' },
  { id: 'huihua', name: '绘画', icon: '🖌️' },
  { id: 'guichu', name: '鬼畜', icon: '🤪' },
  { id: 'youxi', name: '游戏', icon: '🎮' },
  { id: 'zixun', name: '资讯', icon: '📰' },
  { id: 'zhishi', name: '知识', icon: '📚' },
  { id: 'ai', name: '人工智能', icon: '🤖' },
  { id: 'kejishuma', name: '科技数码', icon: '💻' },
  { id: 'qiche', name: '汽车', icon: '🚗' },
  { id: 'shishang', name: '时尚美妆', icon: '💄' },
  { id: 'jiaju', name: '家装房产', icon: '🏠' },
  { id: 'huwai', name: '户外潮流', icon: '🏕️' },
  { id: 'jianshen', name: '健身', icon: '💪' },
  { id: 'tiyu', name: '体育运动', icon: '⚽' },
  { id: 'shougong', name: '手工', icon: '🧵' },
  { id: 'meishi', name: '美食', icon: '🍜' },
  { id: 'xiaojuchang', name: '小剧场', icon: '🎭' },
  { id: 'lvyou', name: '旅游出行', icon: '✈️' },
  { id: 'sannong', name: '三农', icon: '🌾' },
  { id: 'dongwu', name: '动物', icon: '🐾' },
  { id: 'qinzi', name: '亲子', icon: '👨‍👩‍👧' },
  { id: 'jiankang', name: '健康', icon: '🩺' },
  { id: 'qinggan', name: '情感', icon: '💌' },
  { id: 'vlog', name: 'vlog', icon: '🎥' },
  { id: 'xingqu', name: '生活兴趣', icon: '🌟' },
  { id: 'jingyan', name: '生活经验', icon: '🧭' },
];

/** 分区名列表（兼容旧代码/测试） */
export const CATEGORY_NAMES = CATEGORIES.map((c) => c.name);

/** 按中文名查分区对象 */
export function getCategoryByName(name) {
  return CATEGORIES.find((c) => c.name === name) || null;
}
