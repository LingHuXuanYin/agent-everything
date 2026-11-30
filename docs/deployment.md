# 部署文档（deployment）

## 运行形态

- 单进程 FunctionWeb（Node.js 20+），`run.sh` 在 `dist/` 内启动，监听 `PORT`（默认 8000），同一端口托管前端静态站点与 `/api`。
- `build.sh`：`npm ci` → `npm run build` → prune → 组装 `dist/`（`server/`、`web/dist/`、`data/`、生产 `node_modules/`）。

## 环境变量

| 变量 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- |
| `SUPABASE_URL` | 建议 | — | Supabase 项目地址 |
| `SUPABASE_ANON_KEY` / `SUPABASE_PUBLISHABLE_KEY` | 建议 | — | 只读 key；`SUPABASE_SERVICE_ROLE_KEY` 仅用于同步脚本，不要注入前端 |
| `SNAPSHOT_CACHE_MS` | 否 | `30000` | 快照缓存毫秒；`0` 为每次请求都读库 |
| `PORT` | 否 | `8000` | 监听端口 |
| `HOST` | 否 | `0.0.0.0` | 监听地址 |
| `DATA_FILE` | 否 | 自动探测 | 本地回退快照路径 |
| `INGEST_TOKEN` | 否 | — | 生产启用 `/api/ingest` 时必填 |

未配置 Supabase 时服务端自动回退本地快照，站点仍可用；配置后数据库优先。

## Supabase 初始化

1. 在 Supabase SQL Editor 执行 [supabase/schema.sql](../supabase/schema.sql)（新库建表 + 权限，可重复执行）。
2. 已有库执行 [supabase/migrations/20261130-beijing-time.sql](../supabase/migrations/20261130-beijing-time.sql)，把时间列迁移为北京时间。
3. 在 GitHub 仓库 Secrets 配置 `SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`，供每日同步使用。
4. 在部署平台注入 `SUPABASE_URL` 与只读 key（anon / publishable）。

## 发布流程

1. 合并代码到 `main`；
2. 平台按 `build.sh` 构建、`run.sh` 启动；
3. 访问 `/api/health` 确认 `source` 与 `snapshotAt`；
4. 访问 `/api/overview` 确认五类条数。

## 数据同步

- `.github/workflows/sync-supabase.yml`：每天 00:00 UTC（北京时间 08:00）抓取 → 同步 → 校验（`sync:supabase:check`）。
- 手动触发：GitHub Actions → Sync prices to Supabase → Run workflow。
- 本地：`SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run sync:supabase`。

## 回滚

- 代码回滚：回退到上一个可用提交并重新部署。
- 数据回滚：`data/snapshot.json` 随构建产物发布，回退代码即回退数据；数据库可用 Supabase 备份恢复。
- 时间迁移不可逆（timestamptz → timestamp），如需回退需自行用备份恢复。

## 常见故障

| 现象 | 排查 |
| --- | --- |
| `/api/overview` 返回 `source: local` | 部署环境缺少 `SUPABASE_URL` / 只读 key，或数据库不可达 |
| `source: mixed` | 某分类在数据库为空，已用本地快照补齐，检查同步任务 |
| 时间显示为 UTC | 未执行北京时间迁移脚本 |
| 同步失败提示 WebSocket | Node 版本过低或 `@supabase/supabase-js` 未固定为 2.45.4 |
