/**
 * 行情日线读取（src/backend）。
 *
 * 从 Supabase 的 `market_daily_bars` 读取每日区间，按标的聚合成
 * `MarketSeries`。历史只以数据库为准，不再依赖构建产物里的 JSON 文件。
 */

import type { MarketBar, MarketMode, MarketSeries } from '../shared/market-types.js';
import type { Currency } from '../shared/types.js';
import { getSupabaseConfig } from './env.js';
import { createFetchHttpClient } from './http-client.js';

const PAGE_SIZE = 1000;
const TIMEOUT_MS = 4000;

interface MarketBarRow {
  instrument_key: string;
  day: string;
  mode: string;
  gpu: string;
  vram_gb: number | null;
  currency: string | null;
  low: number | string;
  high: number | string;
  mid: number | string | null;
  samples: number | string | null;
}

/** 数值列可能被 PostgREST 以字符串返回，统一转成 number。 */
function toNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** 把一行数据库记录转换成日线区间；缺少 avg 时以 mid 代替。 */
function toBar(row: MarketBarRow): MarketBar {
  const mid = row.mid === null ? toNumber(row.low) : toNumber(row.mid);
  return {
    date: row.day,
    low: toNumber(row.low),
    high: toNumber(row.high),
    mid,
    avg: mid,
    sampleCount: toNumber(row.samples),
    regionCount: 0,
    providerCount: 0,
  };
}

/**
 * 从 `market_daily_bars` 读取全部历史。
 * 返回：按标的聚合的序列；未配置、请求失败或无数据时返回 null，
 * 由调用方决定是否回退本地历史文件。
 */
export async function readMarketBarsFromDb(): Promise<MarketSeries[] | null> {
  const config = getSupabaseConfig();
  if (!config) return null;

  const base = config.url.replace(/\/+$/, '');
  const headers = {
    apikey: config.key,
    authorization: `Bearer ${config.key}`,
    accept: 'application/json',
  };
  const http = createFetchHttpClient();

  try {
    const rows: MarketBarRow[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const search =
        'select=instrument_key,day,mode,gpu,vram_gb,currency,low,high,mid,samples' +
        `&order=instrument_key.asc,day.asc&limit=${PAGE_SIZE}&offset=${offset}`;
      const page = await http.getJson<MarketBarRow[]>(
        `${base}/rest/v1/market_daily_bars?${search}`,
        headers,
        TIMEOUT_MS,
      );
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }

    if (rows.length === 0) return null;

    const byKey = new Map<string, MarketSeries>();
    const seen = new Set<string>();

    for (const row of rows) {
      if (row.mode !== 'hourly' && row.mode !== 'monthly') continue;
      const mode: MarketMode = row.mode;
      const mark = `${row.instrument_key}|${row.day}`;
      if (seen.has(mark)) continue;
      seen.add(mark);

      let series = byKey.get(row.instrument_key);
      if (!series) {
        series = {
          key: row.instrument_key,
          mode,
          gpu: row.gpu,
          vramGb: toNumber(row.vram_gb),
          currency: (row.currency === 'USD' ? 'USD' : 'CNY') as Currency,
          bars: [],
        };
        byKey.set(row.instrument_key, series);
      }
      series.bars.push(toBar(row));
    }

    for (const series of byKey.values()) {
      series.bars.sort((a, b) => a.date.localeCompare(b.date));
    }

    return [...byKey.values()];
  } catch (error) {
    console.warn(
      '[market-bars] 读取 market_daily_bars 失败，回退本地历史：',
      (error as Error).message,
    );
    return null;
  }
}
