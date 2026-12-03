/**
 * 数字/粉丝数格式化工具。
 */
export function formatFans(fans) {
  const n = Number(fans);
  if (!Number.isFinite(n)) return '0';
  if (n >= 100_000_000) return (n / 100_000_000).toFixed(2) + '亿';
  if (n >= 10_000) return (n / 10_000).toFixed(1) + '万';
  return String(n);
}

export function formatNumber(n) {
  return Number(n).toLocaleString('zh-CN');
}
