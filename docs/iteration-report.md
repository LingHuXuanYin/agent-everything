# 迭代报告（iteration-report）

## 2026-12-01 · 算力行情第一版

- **涉及模块**：
  - 新增：`src/shared/market-types.ts`、`src/features/market/`（`normalize.ts` / `candle.ts` / `selectors.ts`）、`src/backend/market-history.ts`、`src/backend/market-service.ts`、`src/backend/routes/market.ts`、`src/web/src/pages/`（`HomePage.tsx` / `MarketPage.tsx` / `MarketCardPage.tsx`）、`src/web/src/components/MarketViz.tsx`、`src/web/src/lib/useMarket.ts`、`scripts/backfill-market-history.ts`、`data/market-history.json`。
  - 修改：`src/backend/index.ts`（注册 `/api/market`）、`src/web/src/App.tsx`（路由）、`src/web/src/main.tsx`（BrowserRouter）、`src/web/src/components/{Nav,Footer}.tsx`、`src/web/src/styles.css`、`package.json` / `package-lock.json`（`react-router-dom`、`market:backfill`）。
- **变更摘要**：
  1. 新增行情标的模型：卡型 × 渠道 × 计费方式；卡时与整机月租分别归一化为「元 / 卡时」「元 / 卡·月」，区域只作为报价样本。
  2. 日 K 聚合：`close` 取当日各区域最后报价中位数，`high` / `low` 取全部报价最高 / 最低，`open` 继承前收；无当日报价沿用前收并标记 `stale`。
  3. 历史回填脚本遍历 `git log -- data/snapshot.json`，以真实提交生成 `data/market-history.json`；同日多次提交以更晚为准，并始终叠加当前工作区快照。当前仅有 1 个交易日（2026-11-30），共 100 个标的、100 根日 K。
  4. 后端新增只读 `/api/market`，合并当前快照与历史，缓存 60 秒；原 `/api/health|overview|snapshot|offers|ingest` 未改动。
  5. Web 端引入 `react-router-dom`，新增真实路由 `/market` 与 `/market/card/:key`；列表按卡型分组、可展开渠道行，筛选 / 排序 / 展开写入 URL；详情页自绘 SVG 日 K（红涨绿跌），并展示区域报价。
- **影响面**：**部署方案无变更**。`build.sh` 的 `cp -R data dist/` 会自动带上 `market-history.json`；构建产物、端口、环境变量与现有 API 契约不变。每日刷新流程需追加 `npm run market:backfill`，已同步到定时任务。
- **自测结论**：`npm run typecheck`、`npm run build` 通过；本地 `node dist/server/backend/index.js` 验证 `/api/market` 返回 100 个标的、100 条 series，`/api/overview` 与五类 `offers` 条数仍为 72 / 43 / 48 / 18 / 12；浏览器验证 `/market` 标题、分组展开、渠道价格与 `/market/card/:key` 的「日 K 线」及返回链路均正常。

## 2026-11-30 · Supabase 优先读取 + 北京时间

- **涉及模块**：`server/src/env.ts`（新增）、`server/src/supabase.ts`（新增）、`server/src/store.ts`、`server/src/routes/data.ts`、`server/src/index.ts`、`server/src/types.ts`、`scripts/sync-supabase.mjs`、`supabase/schema.sql`、`supabase/migrations/20261130-beijing-time.sql`（新增）、`.github/workflows/sync-supabase.yml`、`package.json`。
- **变更摘要**：
  1. 服务端改为 Supabase 优先读取，带 30 秒缓存、并发合并与按分类本地回退；`/api/overview` 增加 `source` 字段。
  2. 同步脚本写入北京时间，新增五类条数日志与只读校验 `--check`；工作流在同步后自动校验。
  3. 数据库时间列迁移为 `timestamp without time zone`（Asia/Shanghai），新增一次性迁移脚本。
- **影响面**：**部署方案已变更**——新增 `SUPABASE_URL` / 只读 key / `SNAPSHOT_CACHE_MS` 环境变量，README「部署」章节与 `docs/deployment.md` 已同步更新；数据库需执行一次时间迁移。
- **自测结论**：`npm run typecheck`、`npm run build` 通过；无 Supabase 配置时本地启动 `/api/overview` 返回 `source: local`，五类条数 72 / 43 / 48 / 18 / 12；`toBeijingIso` 对 timestamptz 与无时区字符串均正确归一为 `+08:00`；`sync:supabase --dry-run` 输出五类条数；`sync:supabase:check` 在缺配置时给出明确提示。

## 2026-11-30 · 源码结构重构（Z 时代规范）

- **涉及模块**：
  - 新增分组：`src/shared/`（`types.ts` / `constants.ts` / `format.ts`）、`src/features/snapshot/`（`query.ts` / `merge.ts` / `reader.ts` / `upsert.ts`）、`src/backend/`（`index.ts` / `env.ts` / `http-client.ts` / `local-snapshot.ts` / `snapshot-service.ts` / `routes/data.ts`）、`src/web/`（原 `web/` 整体迁入）。
  - 删除旧结构：`server/`、`web/` 顶层目录与重复的 `web/src/types.ts`。
  - 配置：根 `package.json`（workspaces 改为 `src/web` + `src/backend`）、新增 `tsconfig.server.json`、`build.sh`、`run.sh`、`docker-compose.yml`、`src/backend/Dockerfile`、`src/web/Dockerfile`、`src/web/vite.config.ts`、`src/web/src/**` 的 shared 引用。
  - 文档：`README.md`、`docs/deployment.md`、`docs/requirements.md`、本文件。
- **变更摘要**：
  1. 源码按 `src/shared` / `src/features` / `src/backend` / `src/web` 四组分物理隔离；`features` 为纯逻辑、无状态、无 UI，缓存与文件访问收敛到后端。
  2. 数据访问接口化：`SnapshotReader`、`HttpClient` 由后端注入；Supabase 读取器可从 `features` 复用于测试。
  3. 后端编译入口调整为 `dist/server/backend/index.js`，静态站点解析与本地快照解析同时兼容 `dist/` 与开发目录。
  4. `/api/health`、`/api/overview`、`/api/snapshot`、`/api/offers`、`/api/ingest` 路径与返回结构保持不变。
  5. `build.sh` 在复制 `node_modules` 后移除 `@agent-everything` workspace 软链，避免产物包含悬空符号链接。
- **影响面**：**部署方案已变更**——`run.sh` 启动入口、`build.sh` 组装路径、npm workspaces、Dockerfile 与 compose 构建路径全部同步；README「部署」章节与 `docs/deployment.md` 已更新。线上 `/api/*` 契约与每日同步流程不变。
- **自测结论**：`npm run typecheck`、`npm run build` 通过；`node dist/server/backend/index.js` 本地验证 `/api/health`、`/api/overview`（`source: local`，72 / 43 / 48 / 18 / 12）、`/api/offers?category=plans` 正常；在组装后的 `dist/` 内执行 `run.sh`，首页 200、数据解析到 `dist/data/snapshot.json`。线上重新部署为 `dep_6b0d9859312dd8998853a7f2`（succeeded），`https://agent-everything.traesite.cn/api/health`、`/api/overview`、`/api/offers` 返回结构与条数一致。
