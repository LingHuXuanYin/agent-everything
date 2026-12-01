# 部署文档（deployment）

## 运行形态

- 单进程 FunctionWeb（Node.js 20+），`run.sh` 在 `dist/` 内执行 `node server/backend/index.js`，监听 `PORT`（默认 8000），同一端口托管前端静态站点与 `/api`。
- `build.sh`：`npm ci` → `npm run build` → prune → 组装 `dist/`（`server/`、`web/dist/`、`data/`、`生产 node_modules/`）。
- 后端编译产物位于 `dist/server/`：`backend/`、`features/`、`shared/` 三组目录保持源码层级，入口为 `dist/server/backend/index.js`。

## 源码结构

| 目录 | 职责 |
| --- | --- |
| `src/shared/` | 类型、分类常量、格式化工具，前后端共用 |
| `src/features/snapshot/` | 框架无关、无状态逻辑：查询、合并、Supabase 读取器、增量写入 |
| `src/features/market/` | 行情纯逻辑：报价归一化、每日区间聚合、筛选与排序 |
| `src/backend/` | Fastify 路由、环境变量、本地快照文件、行情历史文件、缓存与读取编排（TypeScript） |
| `src/web/` | React + Vite 展示站，含自身 `tsconfig.json`、`vite.config.ts`、`Dockerfile`、`nginx.conf` |
| `scripts/` | 抓取与同步工具，保留在项目根（非运行时业务源码） |

- 后端编译配置为根目录 `tsconfig.server.json`（include `src/backend`、`src/features`、`src/shared`，`rootDir=src`，`outDir=dist/server`）。
- npm workspaces 为 `src/web` 与 `src/backend`；`scripts/` 不参与 workspace。

## 环境变量

| 变量 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- |
| `SUPABASE_URL` | 建议 | — | Supabase 项目地址 |
| `SUPABASE_ANON_KEY` / `SUPABASE_PUBLISHABLE_KEY` | 建议 | — | 只读 key，用于报价读取 |
| `SUPABASE_SERVICE_ROLE_KEY` | 旧版后端 | — | 仅当使用内置 `/api/comments` 时需要；Edge Function 自动注入，不需要 Trae 环境变量 |
| `COMMENT_ADMIN_TOKEN` | 旧版后端 | — | 内置后端的审核 / 删除令牌 |
| `COMMENT_AUTO_APPROVE` | 否 | — | 旧版后端专用；设为 `1` 时评论直接公开 |
| `COMMENT_IP_SALT` | 否 | 内置 | 旧版后端限流 IP 哈希盐 |
| `GITHUB_REPO` | 否 | — | `owner/repo`；旧版后端触发审计用；Edge Function 在 Supabase secrets 配置 |
| `GITHUB_DISPATCH_TOKEN` | 否 | — | 触发 `repository_dispatch` 的 token；Edge Function 在 Supabase secrets 配置 |
| `SNAPSHOT_CACHE_MS` | 否 | `30000` | 快照缓存毫秒；`0` 为每次请求都读库 |
| `PORT` | 否 | `8000` | 监听端口 |
| `HOST` | 否 | `0.0.0.0` | 监听地址 |
| `DATA_FILE` | 否 | 自动探测 | 本地回退快照路径 |
| `MARKET_HISTORY_FILE` | 否 | 自动探测 | 行情历史路径，默认 `data/market-history.json` |
| `GPU_SPECS_FILE` | 否 | 自动探测 | 卡参数路径，默认 `data/gpu-specs.json` |
| `INGEST_TOKEN` | 否 | — | 生产启用 `/api/ingest` 时必填 |

未配置 Supabase 时服务端自动回退本地快照，站点仍可用；配置后数据库优先。评论 Beta 默认走 Supabase Edge Function，**不需要 Trae 运行时环境变量**；只有继续使用内置 `/api/comments` 时才需要 `SUPABASE_SERVICE_ROLE_KEY` 等旧版变量。授权码哈希始终由管理员在 Supabase SQL Editor 手动写入。

## Supabase 初始化

1. 在 Supabase SQL Editor 执行 [supabase/schema.sql](../supabase/schema.sql)（新库建表 + 权限，可重复执行）。
2. 已有库执行 [supabase/migrations/20261130-beijing-time.sql](../supabase/migrations/20261130-beijing-time.sql)，把时间列迁移为北京时间。
3. 在 GitHub 仓库 Secrets 配置 `SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`，供每日同步使用。
4. 在部署平台注入 `SUPABASE_URL` 与只读 key（anon / publishable）。
5. 评论 Beta：
   - 先执行 [20261201-comments.sql](../supabase/migrations/20261201-comments.sql)（若 `comments` 表尚未创建），再执行 [20261202-comments-quota.sql](../supabase/migrations/20261202-comments-quota.sql) 建 `comment_settings` / `comment_quota` 与数据库函数；
   - 在 Supabase SQL Editor 执行 `select public.set_comment_code('你的授权码');` 写入哈希；
   - 部署 Edge Function（Supabase 自动注入 `SUPABASE_URL` 与 `SUPABASE_SERVICE_ROLE_KEY`）：
     ```bash
     npx supabase functions deploy comments \
       --project-ref njjavzhqduohhaycxoqt --no-verify-jwt
     ```
   - 可选：在 Supabase 函数 secrets 配置 GitHub 审计触发：
     ```bash
     npx supabase secrets set \
       GITHUB_REPO=LingHuXuanYin/agent-everything \
       GITHUB_DISPATCH_TOKEN=<有 repository_dispatch 权限的 PAT> \
       --project-ref njjavzhqduohhaycxoqt
     ```
   - 前端地址在 [comments-endpoint.ts](../src/web/src/lib/comments-endpoint.ts)；Trae 部署不需要评论相关环境变量。

## 发布流程

1. 合并代码到 `main`；
2. 平台按 `build.sh` 构建（`dist/server` 由 tsc 直接产出，`dist/web/dist` 来自 `src/web/dist`）、`run.sh` 启动；
3. 访问 `/api/health` 确认 `source` 与 `snapshotAt`；
4. 访问 `/api/overview` 确认五类条数；
5. 访问首页确认静态资源正常（后端会依次探测 `dist/web/dist`、`src/web/dist` 等候选目录）。

变更源码目录后不得沿用旧部署脚本：`run.sh` 入口已从 `server/index.js` 改为 `server/backend/index.js`。

## 数据同步

- `.github/workflows/sync-supabase.yml`：每天 00:00 UTC（北京时间 08:00）抓取 → 同步 → 校验（`sync:supabase:check`）。
- 行情历史：每日价格更新后运行 `npm run market:backfill`，把 Git 中 `data/snapshot.json` 的提交聚合为 `data/market-history.json`；该文件随 `data/` 一起进入构建产物，后端只读。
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
| 启动报 `Cannot find module .../server/backend/index.js` | `dist/` 仍是旧结构（`server/index.js`），按新版 `build.sh` 重新构建 |
| 首页 404 / 只返回 API | 未复制 `src/web/dist`，检查 `build.sh` 的 `dist/web/dist` 组装步骤 |
| 构建报 `BUILD_OUTPUT_INVALID` / `symbolic link target is missing` | `dist/node_modules/@agent-everything/*` 是指向源码目录的 workspace 软链；确认 `build.sh` 复制后执行 `rm -rf dist/node_modules/@agent-everything` |
| 时间显示为 UTC | 未执行北京时间迁移脚本 |
| 同步失败提示 WebSocket | Node 版本过低或 `@supabase/supabase-js` 未固定为 2.45.4 |
