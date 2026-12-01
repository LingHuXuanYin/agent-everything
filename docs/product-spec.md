# 产品说明（product-spec）

## 用户视角

- 打开 **https://agent-everything.traesite.cn** 即可看到五类价格视图，无需登录。
- 分类切换：GPU 裸金属 / GPU 卡时 / 文本 API / 图像视频 / 月费套餐；支持供应商筛选、关键词搜索、价格排序与 USD/CNY 切换。
- 页面顶部展示数据快照时间（北京时间）与数据来源状态：实时（来自 API）或内置快照。

## 数据来源与实时性

- 服务端优先读取 Supabase；数据库不可达或某一分类为空时，该分类回退到构建产物内的本地快照。
- 快照缓存默认 30 秒，`SNAPSHOT_CACHE_MS` 可调；缓存过期后自动重新读库，无需重启。
- `/api/overview` 的 `source` 字段说明当前数据来源：
  - `supabase`：全部来自数据库；
  - `mixed`：部分分类回退本地；
  - `local`：未配置数据库或数据库不可达，全部使用本地快照。

## 时间口径

- `snapshot_meta.snapshot_at` 与各表 `updated_at` 均以 **北京时间（Asia/Shanghai）** 存储与展示。
- 前端对 ISO 时间统一按 `Asia/Shanghai` 格式化，`relativeTime` 基于真实时刻计算，不受存储时区影响。

## 算力行情（/market）

- 标的定义为「卡型 × 显存 × 计费方式」，计费方式分 GPU 卡时与整机月租；渠道与区域只作为当日报价来源，不进标的键。
- 列表页一个卡型一行，直接展示当日最低价 ~ 最高价、价差、渠道 / 区域数与迷你走势；不做渠道展开。搜索与排序写入 URL，可直接分享。
- 详情页展示每日价格区间图（30 / 90 / 180 日 / 全部）、最低 / 最高 / 中位 / 样本统计、卡参数，以及各渠道的原始报价与折合单价。
- 卡参数数据源为 `data/gpu-specs.json`，键为 `${gpu}|${vramGb}`，包含厂商、架构、发布时间、FP16 算力、显存、显存带宽、互联与功耗；详情页按当前卡型读取，后端同时通过 `/api/market` 与 `/api/gpu-specs` 暴露。
- 价格统一为 CNY。卡时按「元 / 卡时」，整机按整机月租摊薄为「元 / 卡·月」。
- 每日区间口径：不设开盘 / 收盘价；`low` / `high` 取当日该卡在全部渠道、全部区域报价中的最低 / 最高，`mid` 为当日报价中位数（参考）。无当日报价时沿用前一日区间并标记「沿用前一日」。
- 历史来自 Git 中每次 `data/snapshot.json` 提交，由 `npm run market:backfill` 回填为 `data/market-history.json`；新的一天在下一个交易日刷新后自动追加。

## 帮助中心（/help）

- 联系我们：公众号与微信两张二维码卡片；图片放在 `src/web/public/qr-official.jpg` 与 `qr-wechat.jpg`。
- 使用手册：从首页看全貌、浏览与筛选报价、查看算力行情、进入单卡详情、通过 API 接入五步。
- 迭代记录：由产品团队手动维护的 `src/web/src/data/changelog.ts`，按上线时间倒序展示，与 Git 提交历史无关。
- 顶部导航：「算力行情」按钮进入 `/market`，「帮助」进入 `/help`。

## 评论 Beta（/comments）

- 展示 `approved` 评论，按北京时间倒序；默认先审后发，提交成功提示“审核通过后显示”。
- 授权码明文不写入仓库、不写入数据库；管理员在 Supabase SQL Editor 手动执行 `select public.set_comment_code('...');`，由数据库函数生成 bcrypt 哈希写入 `comment_settings`。提交时由 `submit_comment()` 在数据库内比对。
- 评论独立存放在 Supabase `public.comments` 表，与报价表分离；匿名用户只能读取 `approved`，写入由 Supabase Edge Function 以 `service_role` 调用数据库函数完成，Trae 站点不需要评论相关环境变量。
- 每日全站最多写入 10 条（北京时间），由 `submit_comment()` 在事务内 `select ... for update` 配额行并原子递增；超过后返回 429。
- 写成功后 Edge Function 通过 `repository_dispatch` 触发 GitHub Actions「Comment audit」做二次审计；审计只传 comment id，不传内容与授权码。
- 人工审核使用 `npm run comments:review -- list|approve|reject|delete`，或使用 Supabase `pending_comments` 视图。
- 内容按纯文本渲染；昵称最多 24 字，内容最多 500 字；单 IP 10 分钟内最多 6 次提交，两次提交至少间隔 5 秒。
- 未部署评论 Edge Function 或授权码哈希未初始化时，评论页提示“评论功能尚未开通”。

## API 用法

```bash
# 覆盖统计与来源
curl https://agent-everything.traesite.cn/api/overview

# 算力行情：卡型列表 + 每日最低 / 最高价区间 + 卡参数
curl https://agent-everything.traesite.cn/api/market

# GPU 卡参数
curl https://agent-everything.traesite.cn/api/gpu-specs

# 五类报价
curl "https://agent-everything.traesite.cn/api/offers?category=gpu-hourly&q=H100"
curl "https://agent-everything.traesite.cn/api/offers?category=media-api"
curl "https://agent-everything.traesite.cn/api/offers?category=plans"
```

`category` 取值：`gpu-baremetal`、`gpu-hourly`、`text-api`、`media-api`、`plans`。
