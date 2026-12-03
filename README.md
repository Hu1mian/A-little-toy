# 🎴 B站UP主集换式抽卡（GitHub Pages 静态部署版）

纯 **HTML / CSS / JavaScript（ES Modules）** 的抽卡游戏。数据来自仓库内的 **本地 JSON「数据库」**（`/data/`），
前端用原生 `fetch` 读取，可直接部署到 **GitHub Pages**，无需后端、无需跨域配置。

> - **第一阶段**：基础架构、数据结构与本地缓存核心逻辑
> - **第二阶段**：UI 与卡牌样式（卡盒网格 / 稀有度 / SP 镜碎特效）
> - **第三阶段**：图鉴系统与数据管理（排序过滤 / 删除 / 新卡盒重置）
> - **第四阶段**：Akie秋绘彩蛋、欢迎弹窗、全屏特效、性能与响应式
> - **第五阶段**：静态化重构 —— `/data/` JSON 数据库 + `fetch` 异步加载 + `fetch_data.js` 抓取脚本 ✅

---

## 一、目录结构

```
2.0/
├── index.html                  # 主入口（含 Loading 动画 / 欢迎弹窗 / 错误弹窗 / 全屏特效层）
├── fetch_data.js               # ★ Node.js 数据抓取脚本（axios + WBI 签名）→ 写入 /data/
├── package.json                # type:module；dev / test / gen-sample / fetch-data
├── .nojekyll                   # GitHub Pages 关闭 Jekyll 处理
├── data/                       # ★ 本地 JSON「数据库」
│   ├── categories.json         # 分区目录 [{id,name,icon}]
│   ├── pool_fanju.json         # 番剧卡池 [{uid,name,avatar,fans}]
│   ├── pool_guochuang.json     # 国创卡池
│   ├── ...                     # 其余分区各一个 pool_<id>.json
│   └── sp_pool.json            # 1000w+ 的 SP 卡 + Akie秋绘（可选）
├── scripts/
│   └── gen-sample-data.mjs     # 生成示例 /data/（无网络时也能跑）
├── css/
│   ├── style.css               # 主题 / 卡盒 / 卡牌 / SP 特效
│   ├── codex.css               # 图鉴 / 删除按钮 / 新卡盒
│   ├── fx.css                  # AKIE 定制卡 / 全屏特效 / 欢迎弹窗 / 响应式
│   └── loading.css             # Loading 动画 / 错误弹窗
├── js/
│   ├── main.js                 # 装配：initGame(catalog,pools)、抽卡、图鉴、重置
│   ├── ui.js                   # UI：异步 boot、Loading、错误提示、视图切换
│   ├── render.js               # 数据 → DOM（卡牌 / 卡盒块 / 头像兜底）
│   ├── config/
│   │   ├── categories.js       # 分区种子（生成 categories.json / mock / 抓取映射）
│   │   ├── rarity.js           # 稀有度规则
│   │   ├── game.js             # 卡盒规模 / 保底 / SP、AKIE 概率
│   │   └── storage-keys.js     # LocalStorage 键名
│   ├── data/
│   │   ├── datastore.js        # ★ fetch JSON + 内存缓存 + 卡牌补全
│   │   └── mock-data.js        # 测试用 mock 数据库
│   ├── core/
│   │   ├── card.js  box.js  gacha.js  codex.js
│   ├── storage/storage.js      # LocalStorage 工具（仅存游戏状态）
│   └── utils/
│       ├── random.js  format.js
└── tests/
    ├── core.test.mjs  phase3.test.mjs  phase4.test.mjs
    └── data.test.mjs           # 校验 /data/ JSON 结构与 hydrate 逻辑
```

---

## 二、快速运行

```bash
# 任意静态服务器（fetch 需要 http，不能直接双击 file://）
python -m http.server 8080
# 或： py -m http.server 8080
# 或： npx --yes serve -l 8080 .
```

打开 <http://localhost:8080>。

```bash
npm test           # 跑四套测试（core / phase3 / phase4 / data）
npm run gen-sample # 重新生成示例 /data/
npm run fetch-data # 抓取真实 B站 数据（需先 npm install）
```

---

## 三、部署到 GitHub Pages

1. 把整个目录（含 `data/`）提交到 GitHub 仓库；
2. 仓库 **Settings → Pages → Build and deployment** 选择 `Deploy from a branch`，分支 `main`、目录 `/ (root)`；
3. 等待构建完成，访问 `https://<用户名>.github.io/<仓库名>/`。

要点：
- 所有路径都是相对路径（`./js/...`、`./data/...`），子路径部署无需改代码；
- `fetch('./data/xxx.json')` 与页面同源，**不存在跨域问题**；
- `.nojekyll` 避免 Jekyll 处理静态资源。

---

## 四、本地 JSON 数据库格式

### 1）`data/categories.json`
```json
[
  { "id": "fanju", "name": "番剧", "icon": "📺" },
  { "id": "guochuang", "name": "国创", "icon": "🏮" }
]
```

### 2）`data/pool_<id>.json`（每个分区一个）
```json
[
  { "uid": 10000835, "name": "海叔聊", "avatar": "https://i0.hdslb.com/bfs/face/xxx.jpg@100w_100h.webp", "fans": 26830 },
  { "uid": 10000811, "name": "小哥", "avatar": "https://i0.hdslb.com/bfs/face/yyy.jpg@100w_100h.webp", "fans": 120000 }
]
```
- `rarity` 不落库，由 `fans` 推导（见「稀有度规则」）；`category` 由文件名/分区目录决定。

### 3）`data/sp_pool.json`（可选）
```json
[
  { "uid": 10003601, "name": "喵君", "avatar": "https://...@100w_100h.webp", "fans": 12701741, "category": "番剧" },
  { "uid": "AKIE_1000001", "name": "Akie秋绘", "avatar": "", "fans": 1234567, "category": "音乐", "rarity": "AKIE" }
]
```
- 1000w+ 的 SP 会合并进对应分区的卡池；`AKIE` 仅作抽卡彩蛋，不进入卡盒。

---

## 五、前端数据流与缓存策略

```
页面加载
  └─ ui.js: showLoading('正在连接 B站数据中心…')
       └─ datastore.loadDatabase()
            ├─ fetch('./data/categories.json')
            ├─ Promise.all( fetch('./data/pool_<id>.json') × N )   ← 并行
            └─ fetch('./data/sp_pool.json')（可选，失败忽略）
       └─ 解析 → 内存缓存（模块级，仅一次）
       └─ main.initGame({ catalog, pools }) → 生成/载入卡盒
       └─ hideLoading() → 渲染
```

- **内存缓存**：`datastore` 用模块级变量缓存解析后的数据，整个生命周期只请求一次；
- **不写 LocalStorage**：卡池 JSON 只在内存中，LocalStorage 只存游戏状态（卡盒 / 已抽 UID / 图鉴），
  这样即使 JSON 很大也不会撑爆 5MB 限制（实测初始状态约 650KB）；
- **按需合并**：`pool_<id>.json` 与 `sp_pool.json` 在内存合并，AKIE 被排除出卡池；
- **错误处理**：`categories.json` 失败 → 致命弹窗；单个 `pool_<id>.json` 失败 → 汇总弹窗提示，其余分区照常可玩。

---

## 六、抓取真实数据：`fetch_data.js`

浏览器直接请求 B站 接口会被 CORS 拦截，所以用 Node 在本地抓取、把结果提交到仓库。

```bash
npm install axios
node fetch_data.js
# 建议提供 Cookie 以降低风控：
# Windows PowerShell:
#   $env:BILI_COOKIE="SESSDATA=...; bili_jct=..."; node fetch_data.js
```

脚本做的事：
1. **WBI 签名**：`nav` 接口取 `wbi_img`，按固定字符表拼 `mixinKey`，`md5` 生成 `w_rid`；
2. **分区发现**：拉 B站分区树，按中文名匹配 `tid`（含兜底表）；
3. **抓取作者**：按分区翻页拉「最新视频」，取视频作者 `owner(mid/name/face)`；
4. **查粉丝**：`relation/stat?vmid=<mid>` 取粉丝数，按 `MIN_FANS` 过滤；
5. **落盘**：写 `data/pool_<id>.json`，1000w+ 汇总到 `data/sp_pool.json`（附 Akie秋绘）。

可用环境变量：`BILI_COOKIE`、`MIN_FANS`、`MAX_PER_CATEGORY`、`RANKING_PAGES`、`CONCURRENCY`、`REQUEST_DELAY_MS`。
> B站 接口/风控可能调整，遇到 `-352 / -412` 请降低频率或补充 Cookie。

---

## 七、稀有度规则

| 稀有度 | 颜色 | 粉丝数区间 |
|--------|------|-----------|
| N  | 灰 | [10,000, 50,000) |
| R  | 绿 | [50,000, 150,000) |
| SR | 蓝 | [150,000, 500,000) |
| SSR| 金 | [500,000, 1,000,000) |
| UR-9 ~ UR-1 | 红 | 100w~999w（下标 = `10 - floor(fans/100w)`） |
| SP | 镜碎全息 | ≥ 10,000,000 |
| AKIE | 彩虹 / 隐藏 | 抽卡 0.001% 彩蛋 |

> 1000w 及以上统一判定为 SP；`UR-9~UR-1` 覆盖 100w~999w。

---

## 八、保底机制

每个卡盒 **60 张**：必含 **5 SSR + 1 UR**；SP 6% 随机；其余按权重填 N/R/SR。
盒内不放回抽取，抽满 60 张必然 ≥5 SSR + ≥1 UR。
若某分区真实数据里 SSR/UR 不足，卡盒生成器会**按档位合成兜底卡**，保证保底不破。

---

## 九、LocalStorage 键（只存游戏状态）

| Key | 含义 |
|-----|------|
| `bili_gacha_initialized_v1` | 新用户判断（决定是否弹欢迎弹窗） |
| `bili_gacha_boxes`         | 36 个分区卡盒（当前卡盒状态） |
| `drawn_cards`              | 已抽卡池（UID 数组） |
| `bili_gacha_codex`         | 图鉴：已拥有卡牌完整数据 |
| `bili_gacha_version`       | 数据版本号 |

---

## 十、后续 TODO

- [ ] 大批量数据时改用 IndexedDB 缓存（当前内存缓存已足够）
- [ ] 图鉴重复卡转化 / 集换
- [ ] 抽卡音效、SP / AKIE 全息进一步打磨
