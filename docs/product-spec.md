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

- 标的定义为「卡型 × 渠道 × 计费方式」，计费方式分 GPU 卡时与整机月租；区域不进标的键，而是作为当日报价样本。
- 列表页按卡型分组，组头显示渠道数、起价区间与平均涨跌；展开后是各渠道行，含单价、涨跌幅、覆盖区域数与迷你收盘走势。搜索、渠道筛选、排序与展开状态都写入 URL，可直接分享。
- 详情页展示日 K 线（30 / 90 / 180 日 / 全部）、开高低收与均价、报价样本数，以及当前各区域的原始报价与折合单价。
- 红涨绿跌；价格统一为 CNY。卡时按「元 / 卡时」，整机按整机月租摊薄为「元 / 卡·月」。
- 日 K 口径：`open` 取前一日 `close`，`close` 取当日各区域最后报价的中位数，`high` / `low` 取当日全部报价的最高 / 最低。无当日报价时沿用前收并标记「沿用前收」。
- 历史来自 Git 中每次 `data/snapshot.json` 提交，由 `npm run market:backfill` 回填为 `data/market-history.json`；新的一天在下一个交易日刷新后自动追加。

## API 用法

```bash
# 覆盖统计与来源
curl https://agent-everything.traesite.cn/api/overview

# 算力行情：标的列表 + 日 K 序列
curl https://agent-everything.traesite.cn/api/market

# 五类报价
curl "https://agent-everything.traesite.cn/api/offers?category=gpu-hourly&q=H100"
curl "https://agent-everything.traesite.cn/api/offers?category=media-api"
curl "https://agent-everything.traesite.cn/api/offers?category=plans"
```

`category` 取值：`gpu-baremetal`、`gpu-hourly`、`text-api`、`media-api`、`plans`。
