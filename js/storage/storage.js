/**
 * LocalStorage 读写工具。
 *
 * 特性：
 *  - JSON 序列化/反序列化，读写失败自动降级为内存存储；
 *  - 提供 get / set / remove / has / getArray / pushToArray / size；
 *  - 在无 localStorage 环境（Node、隐私模式、SSR）下可无缝运行（内存兜底），
 *    因此核心逻辑可在 Node 中做单元测试。
 *
 * 性能说明：LocalStorage 是同步 API，大对象反复读写会阻塞主线程。
 * 本项目通过以下方式降低开销：
 *  1. 头像用 URL 而非 Base64，显著减小单卡体积；
 *  2. 种子池不落盘（可由种子确定性重建）；
 *  3. getStatus 只解析一次 drawn_cards（避免 36 次重复解析）。
 */

/** 探测可用的 localStorage，不可用返回 null */
function detectLocalStorage() {
  try {
    const s = window.localStorage;
    const probe = '__bili_gacha_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

/**
 * 创建存储适配器。
 * @param {Storage|null} [backend] 传入 Storage 实现；undefined 表示自动探测（失败用内存）。
 */
export function createStorage(backend = undefined) {
  const store = backend !== undefined ? backend : detectLocalStorage();
  // 每个适配器独立的内存兜底，避免多个实例共享数据
  const mem = new Map();

  const rawGet = (key) => {
    if (store) return store.getItem(key);
    return mem.has(key) ? mem.get(key) : null;
  };
  const rawSet = (key, str) => {
    if (store) store.setItem(key, str);
    else mem.set(key, str);
  };
  const rawRemove = (key) => {
    if (store) store.removeItem(key);
    else mem.delete(key);
  };
  const rawHas = (key) => (store ? store.getItem(key) !== null : mem.has(key));

  return {
    /** 读取并 JSON 反序列化；异常/缺失时返回 fallback */
    get(key, fallback = null) {
      try {
        const raw = rawGet(key);
        if (raw === null || raw === undefined) return fallback;
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    },

    /** 写入（JSON 序列化），成功返回 true（配额超限等会返回 false 而不抛错） */
    set(key, value) {
      try {
        rawSet(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },

    /** 删除指定 key */
    remove(key) {
      try {
        rawRemove(key);
        return true;
      } catch {
        return false;
      }
    },

    /** 是否存在该 key */
    has(key) {
      return rawHas(key);
    },

    /** 读取数组（保证返回数组） */
    getArray(key) {
      const v = this.get(key, []);
      return Array.isArray(v) ? v : [];
    },

    /** 向数组尾部追加并回写，返回新数组 */
    pushToArray(key, value) {
      const arr = this.getArray(key);
      arr.push(value);
      this.set(key, arr);
      return arr;
    },

    /** 估算当前存储占用（字节，UTF-16 近似），用于检查 5MB 限制 */
    size() {
      try {
        let bytes = 0;
        if (store) {
          for (let i = 0; i < store.length; i++) {
            const k = store.key(i);
            const v = store.getItem(k) || '';
            bytes += (k.length + v.length) * 2;
          }
        } else {
          for (const [k, v] of mem) bytes += (k.length + v.length) * 2;
        }
        return bytes;
      } catch {
        return 0;
      }
    },
  };
}

/** 默认单例：浏览器 localStorage（失败降级内存） */
export const storage = createStorage();
