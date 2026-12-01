# 迭代报告（iteration-report）

## 2026-12-01 · 算力行情第一版

- **涉及模块**：
  - 新增：`src/shared/market-types.ts`、`src/features/market/`（`normalize.ts` / `candle.ts` / `selectors.ts`）、`src/backend/market-history.ts`、`src/backend/market-service.ts`、`src/backend/routes/market.ts`、`src/web/src/pages/`（`HomePage.tsx` / `MarketPage.tsx` / `MarketCardPage.tsx`）、`src/web/src/components/MarketViz.tsx`、`src/web/src/lib/useMarket.ts`、`scripts/backfill-market-history.ts`、`data/market-history.json`。
  - 修改：`src/backend/index.ts`（注册 `/api/market`）、`src/web/src/App.tsx`（路由）、`src/web/src/main.tsx`（BrowserRouter）、`src/web/src/components/{Nav,Footer}.tsx`、`src/web/src/styles.css`、`package.json` / `package-lock.json`（`react-router-dom`、`market:backfill`）。
- **变更摘要**：
  1. 行情标的模型：卡型 × 显存 × 计费方式；卡时与整机月租分别归一化为「元 / 卡时」「元 / 卡·月」。渠道与区域只作为当日报价来源，不进入标的键。
  2. 每日区间：`low` / `high` 取当日该卡在全部渠道、全部区域报价中的最低 / 最高，`mid` 为当日报价中位数，`avg` 为均值；**不设开盘 / 收盘价**。无当日报价沿用前一日区间并标记 `stale`。
  3. 历史回填脚本遍历 `git log -- data/snapshot.json`，以真实提交生成 `data/market-history.json`；同日多次提交以更晚为准，并始终叠加当前工作区快照。当前仅有 1 个交易日（2026-11-30），共 67 个卡型标的、67 条日区间。
  4. 后端新增只读 `/api/market`，合并当前快照与历史，缓存 60 秒；原 `/api/health|overview|snapshot|offers|ingest` 未改动。
  5. Web 端引入 `react-router-dom`，新增真实路由 `/market` 与 `/market/card/:key`。列表一个卡型一行，直接展示今日最低 ~ 最高价与价差，不做渠道展开；详情页自绘 SVG 每日区间图，并在下方展示各渠道报价。
  6. 新增 `/help` 帮助页：联系我们（公众号 / 微信二维码，图片缺失时占位）、使用手册、人工维护的迭代记录 `src/web/src/data/changelog.ts`。导航「浏览价格」改为「算力行情」，「行情」入口改为「帮助」。
  7. 单卡详情新增「卡参数」：数据源为 `data/gpu-specs.json`，后端 `gpu-specs.ts` 读取并挂到 `/api/market` 与新增的 `/api/gpu-specs`；展示厂商、架构、发布时间、FP16 算力、显存、带宽、互联与功耗。移除行情列表与详情中的口径说明文字，页脚改为「开源算力价格集市…商务合作请跳转至帮助界面」。
  8. 新增评论 Beta：独立 `/comments` 页面与 `public.comments` 表；管理员在 Supabase SQL Editor 手动写入授权码 bcrypt 哈希，数据库函数比对后写入；每日 10 条上限由 `submit_comment()` 事务内原子校验。前端通过 Supabase Edge Function 写入（Trae 站点不需要评论环境变量），写成功后由 Edge Function 触发 GitHub Actions 审计；人工审核使用 `scripts/review-comments.mjs`。未部署函数或哈希未初始化时页面提示功能未开通，不写入实例本地文件。
- **影响面**：**部署方案无变更**。`build.sh` 的 `cp -R data dist/` 会自动带上 `market-history.json`；构建产物、端口、环境变量与现有 API 契约不变。每日刷新流程需追加 `npm run market:backfill`，已同步到定时任务。
- **自测结论**：`npm run typecheck`、`npm run build` 通过；本地 `node dist/server/backend/index.js` 验证 `/api/market` 返回 67 个卡型标的（28 卡时 + 39 整机）与 67 条区间序列，`/api/overview` 与五类 `offers` 条数仍为 72 / 43 / 48 / 18 / 12；浏览器验证 `/market` 的单卡一行、今日最低 / 最高价，`/market/card/:key` 的「每日价格区间」「各渠道报价」，以及 `/help` 的三个区块与导航跳转均正常。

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
