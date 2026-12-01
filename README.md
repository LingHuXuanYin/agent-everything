# agent everything

> 全网 AI 算力与模型 API 的价格情报站 · GPU 裸金属 / 卡时 / 文本推理 / 图像视频 / 月费套餐

一个对外展示的价格聚合站点：统一抓取、归一化并展示不同供应商的 GPU 租赁与模型 API 报价，按卡时、1M tokens、单张、每秒等口径直接对比，并可经由 API 接入 Agent。

## 在线 Demo

**https://agent-everything.traesite.cn**

- 展示站与数据 API 同一域名：`/api/overview`、`/api/snapshot`、`/api/offers?category=gpu-hourly&q=H100`
- 无需登录，所有人可见

## 功能

- **四类价格视图**：GPU 裸金属、GPU 卡时、文本推理 API、图像 / 视频生成 API，外加月费套餐。
- **价格浏览器**：分类切换、供应商筛选、关键词搜索、按价格/型号排序、USD/CNY 币种切换。
- **算力行情**：按卡型记录每日全渠道的最低价 ~ 最高价，独立路由 `/market` 与 `/market/card/:key`；列表一个卡型一行，详情看每日区间、卡参数与各渠道报价。
- **帮助中心**：独立 `/help`，含公众号 / 微信二维码、使用手册与人工维护的产品迭代记录。
- **评论 Beta**：独立 `/comments`，展示已审核评论；提交需授权码，默认先审后发，评论存放在 Supabase 独立 `comments` 表。
- **对比图表**：同型号卡时价格带、文本模型输出成本、生图/生视频单次成本。
- **实时数据 API**：服务端优先读取 Supabase，数据库不可用时按分类回退本地快照；站点与 Agent 共用同一份数据。
- **抓取入库接口**：抓取管道可将归一化后的报价 POST 到 `/api/ingest`。

## 项目结构

源码统一放在 `src/`，按「共享 / 业务逻辑 / 后端 / Web」四组分物理隔离：

```
agent-everything/
├── src/
│   ├── shared/                 # 类型 / 常量 / 格式化（前后端共用）
│   │   ├── types.ts            # Category / Snapshot / Overview 等
│   │   ├── constants.ts        # CATEGORY_KEYS / isCategory
│   │   └── format.ts           # 币种折算与日期格式化
│   ├── features/snapshot/      # 框架无关、无状态业务逻辑
│   │   ├── query.ts            # 统计 / 分类过滤 / overview
│   │   ├── merge.ts            # Supabase 与本地快照合并
│   │   ├── reader.ts           # SnapshotReader + HttpClient 接口 + Supabase 读取器
│   │   └── upsert.ts           # 按 id 增量写入（纯函数）
│   ├── features/market/        # 行情纯逻辑：归一化 / 每日区间聚合 / 筛选排序
│   ├── backend/                # Fastify 数据 API（TypeScript）
│   │   ├── index.ts            # 服务入口
│   │   ├── env.ts              # 环境变量加载 / Supabase 配置
│   │   ├── local-snapshot.ts   # 本地快照文件读写
│   │   ├── market-history.ts   # data/market-history.json 只读访问
│   │   ├── gpu-specs.ts        # data/gpu-specs.json 只读访问
│   │   ├── comments-service.ts # 评论表读写（Supabase service_role）
│   │   ├── market-service.ts   # 快照 + 历史合并，60 秒缓存
│   │   ├── snapshot-service.ts # 读取编排 + 30 秒缓存（后端持有状态）
│   │   ├── routes/data.ts      # /health /overview /snapshot /offers /ingest
│   │   └── routes/market.ts    # /market
│   └── web/                    # React + Vite 展示站（含 vite/tsconfig/Dockerfile）
│       └── src/
│           ├── App.tsx
│           ├── styles.css
│           ├── pages/          # 首页 / 行情列表 / 单卡详情
│           ├── components/     # Hero / 分类卡 / 价格浏览器 / 图表 / 方法论 / API
│           └── data/snapshot.ts # 内置快照回退
├── data/                       # 唯一价格数据源与数据源注册表
├── scripts/                    # 抓取 / 同步脚本（工具目录，保留在根）
├── supabase/                   # 建表与迁移 SQL
├── docs/                       # 需求 / 产品 / 部署 / 迭代记录
├── docker-compose.yml          # web(10001) + api(10002)
├── build.sh / run.sh           # 部署构建与启动脚本
├── tsconfig.server.json        # 后端 + features + shared 的编译配置
└── package.json                # npm workspaces: src/web + src/backend
```

> 说明：`scripts/` 是抓取工具而非业务源码，按部署文档约定保留在项目根；后端沿用 TypeScript（未使用 Python），属于对本项目规范基线的显式偏离。

## 本地开发

需要 Node.js 20+。

```bash
npm install
npm run dev
```

- 展示站：http://localhost:5173
- 数据 API：http://localhost:3001/api/overview

单独启动：

```bash
npm run dev:web
npm run dev:server
```

## 构建

```bash
npm run build          # 构建 web + server
npm run typecheck      # 类型检查
npm start              # 运行编译后的 API
```

## 部署

仓库根目录的 `build.sh` / `run.sh` 是部署适配脚本，部署平台直接复用，不再依赖临时脚本：

- `build.sh`：`npm ci`（官方源）→ `npm run build` → prune → 组装 `dist/`（`server/`、`web/dist/`、`data/`、生产 `node_modules/`）
- `run.sh`：在 `dist/` 内以单进程启动，监听 `PORT`（默认 8000），同时托管站点与 `/api`

产物结构：

```
dist/
├── server/backend/index.js  # Fastify 入口（features/shared 编译在 server/ 内）
├── web/dist/                # 前端构建产物
├── data/snapshot.json       # 价格快照
├── node_modules/            # 生产依赖
└── run.sh
```

### 运行环境变量

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `SUPABASE_URL` | 建议 | Supabase 项目地址，如 `https://xxxx.supabase.co` |
| `SUPABASE_ANON_KEY` / `SUPABASE_PUBLISHABLE_KEY` | 建议 | 只读 key，服务端优先从 Supabase 读取 |
| `SNAPSHOT_CACHE_MS` | 否 | 快照缓存毫秒，默认 `30000`；`0` 为每次请求都读库 |
| `PORT` | 否 | 监听端口，默认 `8000` |
| `DATA_FILE` | 否 | 指定本地回退快照路径 |
| `INGEST_TOKEN` | 否 | 启用 `POST /api/ingest` 写入时必填 |
| `SUPABASE_SERVICE_ROLE_KEY` | 旧版后端 | 仅当使用内置 `/api/comments` 时需要；Edge Function 由 Supabase 自动注入，不需要 Trae 环境变量 |
| `COMMENT_ADMIN_TOKEN` | 旧版后端 | 内置后端的审核 / 删除令牌；Edge Function 审核走脚本，不需要 |
| `COMMENT_AUTO_APPROVE` | 否 | 旧版后端专用；设为 `1` 时评论直接公开 |
| `COMMENT_IP_SALT` | 否 | 旧版后端限流 IP 哈希盐 |
| `GITHUB_REPO` | 否 | `owner/repo`；旧版后端触发审计用；Edge Function 在 Supabase secrets 配置 |
| `GITHUB_DISPATCH_TOKEN` | 否 | 触发 `repository_dispatch` 的 GitHub token；Edge Function 在 Supabase secrets 配置 |

未配置 Supabase 时，服务端自动回退到构建产物内的 `data/snapshot.json`，站点仍完整可用；配置后优先读取数据库，五类数据（裸金属 / 卡时 / 文本 / 媒体 / 套餐）任一分类为空时仅该分类回退本地。

评论 Beta 需要依次执行：

1. 若还没有 `comments` 表，先执行 [20261201-comments.sql](supabase/migrations/20261201-comments.sql)；然后执行 [20261202-comments-quota.sql](supabase/migrations/20261202-comments-quota.sql)（新库直接执行 [schema.sql](supabase/schema.sql)）。
2. 在同一 SQL Editor 手动写入授权码哈希（把 `你的授权码` 换成真实值）：
   ```sql
   select public.set_comment_code('你的授权码');
   ```
   数据库只保存 bcrypt 哈希，不保存明文；轮换授权码时重复执行即可。
3. 部署评论 Edge Function（不需要给 Trae 站点加任何 Supabase 环境变量）：
   ```bash
   npx supabase functions deploy comments \
     --project-ref njjavzhqduohhaycxoqt --no-verify-jwt
   ```
   Supabase 会自动注入 `SUPABASE_URL` 和 `SUPABASE_SERVICE_ROLE_KEY`。若要在写成功后触发 GitHub 审计，再配置函数 secrets：
   ```bash
   npx supabase secrets set \
     GITHUB_REPO=LingHuXuanYin/agent-everything \
     GITHUB_DISPATCH_TOKEN=<有 repository_dispatch 权限的 PAT> \
     --project-ref njjavzhqduohhaycxoqt
   ```
4. 前端地址在 [comments-endpoint.ts](src/web/src/lib/comments-endpoint.ts)，部署前端即可，不需要环境变量。

每日全站上限 10 条（北京时间），由数据库 `submit_comment()` 在同一事务内原子校验；写成功后 Edge Function 用 `repository_dispatch` 触发「Comment audit」工作流做二次检查。内置 `/api/comments` 仍保留，但只作为可选后端，需要单独配置上面的旧版环境变量。

人工审核：

```bash
npm run comments:review -- list pending
npm run comments:review -- approve <id>
npm run comments:review -- reject <id>
npm run comments:review -- delete <id>
```

## 数据源

当前已配置并核验的抓取来源（完整入口、字段说明与解析备注见 [data/sources.json](data/sources.json)）：

| 来源 | 裸金属 | 卡时 | token | 已入库 | 状态 |
| --- | :---: | :---: | :---: | --- | --- |
| 极智算 jygpu.com | ✅ | ✅ | ✅ | 16 / 11 / 12 | 已接入 |
| 共绩算力 suanli.cn | ✅ | ✅ | ✅ | 11 / 22 / 7 | 已接入 |
| 猿界算力 apetops.com | ✅ | — | — | 21 | 已接入 |
| 算力圈 suanliquan.com | ✅ | — | — | 3 | 已接入 |
| 阿里云 aliyun.com | ✅ | 待确认 | 待确认 | 1 | 已接入 |
| 腾讯云 cloud.tencent.com | ✅ | ✅ | — | 1 / 1 | 已接入 |
| 百度智能云 cloud.baidu.com | 待确认 | ✅ | 待确认 | 4 | 已接入 |
| 移动云 ecloud.10086.cn | ✅ | ✅ | ✅ | 8 / 5 / 29 | 已接入 |
| 极云科技 | — | — | — | — | 极智算运营方，数据并入 jygpu |

裸金属取整机月租，卡时按单卡归一化，token 价按 1M tokens 记。`sources.json` 中 `status=verified` 表示该入口已人工核验并能解析出价格，`pending` 表示入口待确认或需登录 / 前端渲染。

### 每日自动更新

```bash
npm run crawl:check    # 静态源：只抓取并打印差异，不写文件
npm run crawl          # 静态源：抓取并写回 data/snapshot.json
npm run crawl:render   # 渲染源：极智算裸金属 + 共绩卡时，写回快照
npm run capture        # 渲染源：把其余页面文本抓到 data/rendered/ 供核对
npm run market:backfill  # 从 Git 中的 snapshot.json 提交回填每日价格区间
npm run sync:supabase  # 把快照同步到 Supabase（需 service_role key）
npm run sync:supabase:check  # 只读比对数据库与快照的五类条数
```

- 静态解析：猿界算力（高性能 / 推理两页）、算力圈首页，按机型匹配现有记录并更新月租；
- 渲染解析（Playwright + Chromium）：极智算 GPU 裸金属 16 台、共绩算力 22 个卡时价，按机型 + 区域 / 显存映射；
- 其余页面（极智算卡时与模型 token、阿里云、腾讯云、百度智能云）由 `npm run capture` 输出文本，核对后用 `node scripts/refresh-prices.mjs --set <row-id>=<价格>` 写入；
- 单次变动超过 30% 会被跳过，确认无误后加 `--force`；每次写入同步更新 `meta.snapshotAt`。
- `npm run market:backfill` 会遍历 `git log -- data/snapshot.json`，把每个交易日该卡在全部渠道的最低价 / 最高价聚合成每日区间写入 `data/market-history.json`；同一天以更晚的提交为准，并叠加当前工作区快照。该文件随 `data/` 一起部署，后端只读。
- `data/gpu-specs.json` 是卡参数数据源，键为 `${gpu}|${vramGb}`，包含厂商、架构、发布时间、FP16 算力、显存、带宽、互联与功耗；后端读取后同时挂到 `/api/market` 与 `/api/gpu-specs`。

首次使用渲染抓取需安装浏览器：

```bash
npm i -D playwright
npx playwright install chromium && npx playwright install-deps chromium
```

### 欢迎补充数据源

这是一个开放的比价项目，欢迎通过 PR 补充新的供应商或价格入口：

1. 在 [data/sources.json](data/sources.json) 的 `sources` 中新增来源（或在已有来源下补 `targets`），填写 `providerId`、官网、维度、URL 与解析备注；
2. 新供应商需同时在 `snapshot.json` 的 `providers` 中登记 `id` / `name` / `homepage`；
3. 附上一条可复现的样例报价（型号、价格、计费单位、抓取时间），确认后把 `status` 改为 `verified`；
4. 只采集公开挂牌价，遵守目标站点 robots.txt 与访问频率限制。

也欢迎直接开 Issue 提供线索（官网链接 + 截图即可），我们来接。

## 数据 API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/overview` | 覆盖统计、快照时间与数据来源（`source`） |
| GET | `/api/snapshot` | 完整价格快照 |
| GET | `/api/offers?category=&provider=&q=&limit=` | 分类查询 / 过滤 |
| GET | `/api/market` | 算力行情：卡型列表 + 每日最低 / 最高价区间 + 卡参数 |
| GET | `/api/gpu-specs` | GPU 卡参数：架构、FP16 算力、显存、互联、功耗等 |
| GET | `/api/comments` | 旧版内置后端（可选）：已审核评论；线上前端改用 Edge Function |
| POST | `/api/comments` | 旧版内置后端（可选）：提交评论，需授权码 |
| POST | `/api/comments/:id/moderate` | 旧版内置后端（可选）：审核 / 删除评论 |
| GET/POST | `https://<project>.supabase.co/functions/v1/comments` | 线上评论接口（Supabase Edge Function） |
| POST | `/api/ingest` | 抓取管道写入报价（需 `INGEST_TOKEN`） |

`category` 取值：`gpu-baremetal`、`gpu-hourly`、`text-api`、`media-api`、`plans`。

```bash
curl "http://localhost:3001/api/offers?category=gpu-hourly&q=H100"
```

写入示例：

```bash
curl -X POST "http://localhost:3001/api/ingest" \
  -H "content-type: application/json" \
  -H "x-ingest-token: $INGEST_TOKEN" \
  -d '{"category":"gpu-hourly","rows":[{"id":"hr-example","providerId":"vast","gpu":"H100 SXM","gpuCount":1,"vramGb":80,"price":1.79,"currency":"USD","region":"Marketplace","minTerm":"按秒计费","availability":"available","sourceUrl":"https://vast.ai/pricing"}]}'
```

报价按 `id` 合并去重，写入 `data/snapshot.json`（文件系统只读时仅保留在内存中）。

## Docker

```bash
docker compose up -d --build
```

- Web：http://localhost:10001
- API：http://localhost:10002/api/overview

生产环境请修改 `docker-compose.yml` 中的 `INGEST_TOKEN`。

## 数据持久化

部署环境是单进程 FunctionWeb，**实例本地文件系统不持久**：写入 `data/snapshot.json` 的改动（包括 `POST /api/ingest`）只在该实例生命周期内有效，重新部署或实例回收后丢失，多实例之间也不共享。

因此读取链路以 Supabase 为准：

1. 服务端启动与每个请求（缓存 `SNAPSHOT_CACHE_MS`，默认 30 秒）优先读取 Supabase 的 `providers` / `offers` / `snapshot_meta`；
2. 数据库不可达，或某个分类在数据库中为空时，按分类回退到构建产物内的 `data/snapshot.json`；
3. GitHub Actions 每日 08:00（北京时间）抓取并同步五类数据到 Supabase，写入时间统一为北京时间；
4. `POST /api/ingest` 仍写入本地快照，仅用于临时 / 调试，生产以 Supabase 为准。

首次接入请在 Supabase SQL Editor 执行 [supabase/schema.sql](supabase/schema.sql)；已有库执行 [supabase/migrations/20261130-beijing-time.sql](supabase/migrations/20261130-beijing-time.sql) 把时间列迁移为北京时间，评论功能另执行 [supabase/migrations/20261201-comments.sql](supabase/migrations/20261201-comments.sql) 建 `comments` 表。

## 数据说明

`data/snapshot.json` 当前共 193 条报价，覆盖 41 家服务平台：GPU 裸金属 72 条、GPU 卡时 43 条、文本模型 token 48 条、生图 / 生视频 18 条、月费套餐 12 条。

价格会随厂商调价与库存变化，实际以下单页为准。接入抓取管道后，可按 `sources.json` 的清单每日刷新并替换快照。
