# 迭代报告（iteration-report）

## 2026-11-30 · Supabase 优先读取 + 北京时间

- **涉及模块**：`server/src/env.ts`（新增）、`server/src/supabase.ts`（新增）、`server/src/store.ts`、`server/src/routes/data.ts`、`server/src/index.ts`、`server/src/types.ts`、`scripts/sync-supabase.mjs`、`supabase/schema.sql`、`supabase/migrations/20261130-beijing-time.sql`（新增）、`.github/workflows/sync-supabase.yml`、`package.json`。
- **变更摘要**：
  1. 服务端改为 Supabase 优先读取，带 30 秒缓存、并发合并与按分类本地回退；`/api/overview` 增加 `source` 字段。
  2. 同步脚本写入北京时间，新增五类条数日志与只读校验 `--check`；工作流在同步后自动校验。
  3. 数据库时间列迁移为 `timestamp without time zone`（Asia/Shanghai），新增一次性迁移脚本。
- **影响面**：**部署方案已变更**——新增 `SUPABASE_URL` / 只读 key / `SNAPSHOT_CACHE_MS` 环境变量，README「部署」章节与 `docs/deployment.md` 已同步更新；数据库需执行一次时间迁移。
- **自测结论**：`npm run typecheck`、`npm run build` 通过；无 Supabase 配置时本地启动 `/api/overview` 返回 `source: local`，五类条数 72 / 43 / 48 / 18 / 12；`toBeijingIso` 对 timestamptz 与无时区字符串均正确归一为 `+08:00`；`sync:supabase --dry-run` 输出五类条数；`sync:supabase:check` 在缺配置时给出明确提示。
