# 需求说明（requirements）

## 产品范围

agent-everything 是对外的 AI 算力与模型 API 价格情报站：抓取、归一化并展示 GPU 裸金属、GPU 卡时、文本推理、生图 / 生视频、月费套餐五类报价，同时提供只读数据 API 供 Agent 调用。

数据链路：

1. `scripts/refresh-prices.mjs` / `refresh-rendered.mjs` 抓取官网公开报价，写入 `data/snapshot.json`；
2. `scripts/sync-supabase.mjs` 把快照同步到 Supabase（providers / offers / snapshot_meta）；
3. `server` 运行时优先读取 Supabase，数据库不可用时按分类回退本地快照。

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

- 不迁移现有 monorepo 到 skill 的 `src/` 三组分目录（历史结构，单独迭代处理）。
- 不改抓取源的解析规则与价格口径。
- 不把 service_role key 暴露给前端或写入仓库。
