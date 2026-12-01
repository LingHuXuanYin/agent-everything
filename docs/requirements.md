# 需求说明（requirements）

## 产品范围

agent-everything 是对外的 AI 算力与模型 API 价格情报站：抓取、归一化并展示 GPU 裸金属、GPU 卡时、文本推理、生图 / 生视频、月费套餐五类报价，同时提供只读数据 API 供 Agent 调用。

数据链路：

1. `scripts/refresh-prices.mjs` / `refresh-rendered.mjs` 抓取官网公开报价，写入 `data/snapshot.json`；
2. `scripts/sync-supabase.mjs` 把快照同步到 Supabase（providers / offers / snapshot_meta）；
3. `server` 运行时优先读取 Supabase，数据库不可用时按分类回退本地快照。

## 本次迭代（2026-12-01 · 算力行情第一版）

### 范围

- 新增「卡型 × 显存 × 计费方式」行情标的，计费方式为 GPU 卡时（hourly）与整机月租（monthly）；价格统一折算为 CNY，并摊薄为「元 / 卡时」「元 / 卡·月」。渠道只作为当日报价来源，不进入标的键。
- 每日区间口径：`low` = 当日该卡在全部渠道、全部区域报价中的最低价；`high` = 最高价；另存 `mid`（当日报价中位数）与 `avg`（均值）。**不设开盘 / 收盘价**。当日无报价时沿用前一日区间并标记 `stale`。
- 历史文件 `data/market-history.json` 由 `scripts/backfill-market-history.ts` 从 Git 中 `data/snapshot.json` 的真实提交回填，后端只读；不生成模拟数据。
- 新增独立路由：`/market` 行情列表，一个卡型一行，直接展示当日最低价 ~ 最高价，不做渠道展开；`/market/card/:key` 单卡详情，展示每日价格区间图与各渠道报价。筛选 / 排序写入 URL，SVG 自绘，不引入图表库。
- 新增独立 `/help` 帮助页：联系我们（公众号 / 微信二维码）、使用手册、人工维护的产品迭代记录。顶部「浏览价格」改为「算力行情」，「行情」入口改为「帮助」。
- 新增只读 API `GET /api/market`；原有五类报价 API 与首页保持不变。

### 验收标准

1. `npm run typecheck`、`npm run build` 通过。
2. `GET /api/market` 返回 hourly + monthly 的卡型标的及每日区间；当前快照聚合为 28 个卡时标的、39 个整机标的（共 67 个）。
3. `/market` 每卡一行，展示今日最低价、最高价、价差与渠道 / 区域摘要；不提供渠道展开；搜索与排序可通过 URL 复现。
4. `/market/card/:key` 展示每日价格区间图、最低 / 最高 / 中位 / 样本统计、卡参数（架构、FP16 算力、显存、互联、发布时间等），以及按折合单价升序的各渠道报价；历史不足 2 天时提示「自首次回填起累积」。
5. 卡参数来自 `data/gpu-specs.json`，由后端读取并通过 `/api/market` 与 `/api/gpu-specs` 暴露；不允许在前端硬编码规格。
6. `/help` 展示联系我们、使用手册与人工维护的迭代记录；导航中「算力行情」进入 `/market`，「帮助」进入 `/help`。
7. `/api/overview` 与 `/api/offers` 五类条数仍为 72 / 43 / 48 / 18 / 12，首页价格视图不受影响。
8. 评论 Beta：`/comments` 展示已审核评论；授权码明文不入库，管理员在 Supabase SQL Editor 手动执行 `select public.set_comment_code('...');` 写入 bcrypt 哈希，数据库函数比对后再写入。评论默认 `pending`，公开接口只返回 `approved`；每日全站上限 10 条，由数据库事务原子校验。前端通过 Supabase Edge Function 写入，Trae 站点不需要评论相关环境变量；写成功后由 Edge Function 触发 GitHub Actions 审计。未部署函数或哈希未初始化时返回 `enabled:false`，不得写入实例本地文件。

### 不做

- 不接入实时成交或分钟级行情，仅按交易日记录区间。
- 不改变现有五类报价字段、抓取规则与 Supabase 同步链路。
- 不把 token / 媒体 / 套餐纳入行情标的。

## 本次迭代（2026-11-30）

### 范围

- 服务端读取链路改为 **Supabase 优先**：新增 `server/src/env.ts`（环境变量 / Supabase 配置）与 `server/src/supabase.ts`（PostgREST 只读读取并还原快照），`server/src/store.ts` 增加缓存、并发合并与按分类本地回退。
- 确认并补齐数据库五类报价：裸金属、卡时、文本、生图生视频、月费套餐均写入 `offers`，并提供 `sync:supabase:check` 只读校验条数。
- 数据库时间统一为北京时间：`providers.updated_at`、`offers.updated_at`、`snapshot_meta.snapshot_at`、`snapshot_meta.updated_at` 从 `timestamptz` 迁移为 `timestamp without time zone`（Asia/Shanghai）。

### 验收标准

1. 未配置 Supabase 时，`/api/overview` 返回 `source: "local"`，五类条数为 72 / 43 / 48 / 18 / 12，站点正常展示。
2. 配置 Supabase 后，`/api/overview` 返回 `source: "supabase"`（个别分类为空时为 `mixed`），`snapshotAt` 为 `+08:00`。
3. `npm run sync:supabase:check` 输出五个分类的「数据库 / 快照」条数，全部 `OK` 时退出码为 0。
4. 数据库 Table Editor 中 `snapshot_at` / `updated_at` 显示北京时间，且与 `data/snapshot.json` 的 `snapshotAt` 一致。
5. 五个分类都能通过 `/api/offers?category=...` 查询到数据。

### 不做

- 不迁移现有 monorepo 到 skill 的 `src/` 三组分目录（已在同日「源码结构重构」迭代完成）。
- 不改抓取源的解析规则与价格口径。
- 不把 service_role key 暴露给前端或写入仓库。

## 本次迭代（2026-11-30 · 源码结构重构）

### 范围

- 按 Z 时代规范把源码迁入 `src/` 并物理隔离：`shared/`（类型 / 常量 / 格式化）、`features/snapshot/`（无状态业务逻辑）、`backend/`（Fastify + TypeScript）、`web/`（React + Vite）。
- 业务逻辑接口化：`SnapshotReader` / `HttpClient` 以接口注入实现；`features` 不依赖文件系统、缓存或 UI。
- 状态收敛到后端：30 秒缓存、并发合并、本地文件读写只存在于 `src/backend/snapshot-service.ts` 与 `local-snapshot.ts`。
- 部署脚本与 workspaces 同步到新目录；`docker-compose.yml`、Dockerfile 路径同步。

### 验收标准

1. `npm run typecheck`、`npm run build` 通过。
2. 以 `node dist/server/backend/index.js` 启动后，`/api/health`、`/api/overview`、`/api/offers?category=plans` 返回结构与改动前一致；五类条数为 72 / 43 / 48 / 18 / 12。
3. 在组装后的 `dist/` 内执行 `run.sh`，首页与 `/api` 同一端口可用，数据文件解析到 `dist/data/snapshot.json`。
4. 线上域名 `/api/*` 路径、字段、每日同步与部署方式不变。

### 不做

- 后端不迁移到 Python（保留 TypeScript），属于对规范基线的显式偏离。
- 不改任何 API 字段、分类键、抓取规则或数据库结构。
- 不新增小程序端（当前产品只有 Web 端）。
