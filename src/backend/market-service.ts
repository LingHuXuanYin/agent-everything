/**
 * 行情服务（src/backend）。
 *
 * 合并「数据库历史日线」与「当前快照」：
 *   - 历史序列只读 Supabase 的 `market_daily_bars`；
 *   - 当前快照用于补充当日区间与渠道报价；
 *   - 结果缓存 60 秒，避免每次请求重复读取。
 */

import type {
  MarketBar,
  MarketInstrument,
  MarketMode,
  MarketResponse,
  MarketSeries,
} from '../shared/market-types.js';
import type { MarketSeriesMeta } from '../features/market/normalize.js';
import { buildInstrument, buildMarketDay } from '../features/market/normalize.js';
import { readMarketBarsFromDb } from './market-bars.js';
import { readMarketHistory } from './market-history.js';
import { readGpuSpecs } from './gpu-specs.js';
import { getSnapshotEntry } from './snapshot-service.js';

const CACHE_MS = 60_000;
const MODES: MarketMode[] = ['hourly', 'monthly'];

let cache: { at: number; data: MarketResponse } | null = null;

/** 从历史序列还原标的元信息。 */
function metaOf(series: MarketSeries): MarketSeriesMeta {
  return {
    key: series.key,
    mode: series.mode,
    gpu: series.gpu,
    vramGb: series.vramGb,
    currency: series.currency,
  };
}

/**
 * 获取完整行情：卡型列表 + 每日区间序列。
 * 返回：MarketResponse；数据库历史不可用时回退本地历史文件。
 */
export async function getMarket(): Promise<MarketResponse> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.data;

  const { data: snapshot, source } = await getSnapshotEntry();
  const dbSeries = await readMarketBarsFromDb();
  const historySeries = dbSeries ?? readMarketHistory()?.series ?? [];
  const specs = readGpuSpecs()?.specs ?? {};
  const historyByKey = new Map<string, MarketSeries>(
    historySeries.map((series) => [series.key, series]),
  );

  const instruments: MarketInstrument[] = [];
  const series: Record<string, MarketBar[]> = {};
  const dates = new Set<string>();

  for (const mode of MODES) {
    const day = buildMarketDay(snapshot, mode);
    const keys = new Set<string>(Object.keys(day.bars));
    for (const item of historySeries) {
      if (item.mode === mode) keys.add(item.key);
    }

    for (const key of keys) {
      const historic = historyByKey.get(key);
      const meta = day.metas[key] ?? (historic ? metaOf(historic) : null);
      if (!meta) continue;

      // 历史以数据库为准；当日快照只覆盖同一天或追加更新的一天，
      // 避免快照落后时把数据库里更新的交易日截掉。
      const bars = [...(historic?.bars ?? [])];
      const today = day.bars[key];
      if (today) {
        const last = bars[bars.length - 1];
        if (!last || today.date > last.date) bars.push(today);
        else if (today.date === last.date) bars[bars.length - 1] = today;
      }
      if (bars.length === 0) continue;

      bars.sort((a, b) => a.date.localeCompare(b.date));
      series[key] = bars;
      for (const bar of bars) dates.add(bar.date);
      instruments.push(buildInstrument(meta, day.quotes[key] ?? [], bars));
    }
  }

  const data: MarketResponse = {
    snapshotAt: snapshot.meta.snapshotAt,
    updatedAt: snapshot.meta.snapshotAt,
    dates: [...dates].sort(),
    instruments,
    series,
    specs,
    source,
  };

  cache = { at: Date.now(), data };
  return data;
}
