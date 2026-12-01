/**
 * 浏览器端行情构建：Supabase 快照 + 打包的历史区间 / 卡参数。
 * 逻辑与后端 market-service 保持一致，只是不再经过 /api/market。
 */

import type {
  MarketBar,
  MarketInstrument,
  MarketMode,
  MarketResponse,
  MarketSeries,
} from '../../../shared/market-types';
import type { MarketSeriesMeta } from '../../../features/market/normalize';
import { buildInstrument, buildMarketDay } from '../../../features/market/normalize';
import { mergeToday } from '../../../features/market/candle';
import { gpuSpecs, marketHistory } from './market-static';
import { loadSnapshot } from './snapshot-source';

const CACHE_MS = 60_000;
const MODES: MarketMode[] = ['hourly', 'monthly'];

let cache: { at: number; data: MarketResponse } | null = null;
let inflight: Promise<MarketResponse> | null = null;

function metaOf(series: MarketSeries): MarketSeriesMeta {
  return {
    key: series.key,
    mode: series.mode,
    gpu: series.gpu,
    vramGb: series.vramGb,
    currency: series.currency,
  };
}

async function buildMarket(): Promise<MarketResponse> {
  const { snapshot, live } = await loadSnapshot();
  const history = marketHistory;
  const specs = gpuSpecs.specs ?? {};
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

  return {
    snapshotAt: snapshot.meta.snapshotAt,
    updatedAt: history?.meta.updatedAt ?? snapshot.meta.snapshotAt,
    dates: [...dates].sort(),
    instruments,
    series,
    specs,
    source: live ? 'supabase' : 'local',
  };
}

/** 读取行情：60 秒缓存 + 并发合并。 */
export function loadMarket(): Promise<MarketResponse> {
  if (cache && Date.now() - cache.at < CACHE_MS) {
    return Promise.resolve(cache.data);
  }
  if (inflight) return inflight;

  inflight = buildMarket()
    .then((data) => {
      cache = { at: Date.now(), data };
      return data;
    })
    .finally(() => {
      inflight = null;
    });

  return inflight;
}
