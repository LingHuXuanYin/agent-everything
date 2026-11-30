/**
 * 行情服务（src/backend）。
 *
 * 合并「当前快照」与「Git 回填的历史」：
 *   - 每个计费方式用当前快照聚合出当日日 K；
 *   - 历史序列按日期合并，当日无报价的标的沿用前收并标记 stale；
 *   - 结果缓存 60 秒，避免每次请求重复聚合。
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
import { mergeToday } from '../features/market/candle.js';
import { readMarketHistory } from './market-history.js';
import { getSnapshotEntry } from './snapshot-service.js';

const CACHE_MS = 60_000;
const MODES: MarketMode[] = ['hourly', 'monthly'];

let cache: { at: number; data: MarketResponse } | null = null;

/** 从历史序列还原标的元信息。 */
function metaOf(series: MarketSeries): MarketSeriesMeta {
  return {
    key: series.key,
    mode: series.mode,
    providerId: series.providerId,
    providerShort: series.providerShort,
    providerName: series.providerName,
    gpu: series.gpu,
    vramGb: series.vramGb,
    currency: series.currency,
  };
}

/**
 * 获取完整行情：标的列表 + 日 K 序列。
 * 返回：MarketResponse；历史文件缺失时仅返回当前快照聚合结果。
 */
export async function getMarket(): Promise<MarketResponse> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.data;

  const { data: snapshot, source } = await getSnapshotEntry();
  const history = readMarketHistory();
  const historyByKey = new Map<string, MarketSeries>(
    (history?.series ?? []).map((series) => [series.key, series]),
  );

  const instruments: MarketInstrument[] = [];
  const series: Record<string, MarketBar[]> = {};
  const dates = new Set<string>();

  for (const mode of MODES) {
    const day = buildMarketDay(snapshot, mode);
    const keys = new Set<string>(Object.keys(day.bars));
    for (const item of history?.series ?? []) {
      if (item.mode === mode) keys.add(item.key);
    }

    for (const key of keys) {
      const historic = historyByKey.get(key);
      const meta = day.metas[key] ?? (historic ? metaOf(historic) : null);
      if (!meta) continue;

      const bars = mergeToday(historic?.bars ?? [], day.bars[key] ?? null, day.date);
      if (bars.length === 0) continue;

      series[key] = bars;
      for (const bar of bars) dates.add(bar.date);
      instruments.push(buildInstrument(meta, day.quotes[key] ?? [], bars));
    }
  }

  const data: MarketResponse = {
    snapshotAt: snapshot.meta.snapshotAt,
    updatedAt: history?.meta.updatedAt ?? snapshot.meta.snapshotAt,
    dates: [...dates].sort(),
    instruments,
    series,
    source,
  };

  cache = { at: Date.now(), data };
  return data;
}
