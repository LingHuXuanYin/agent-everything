/**
 * 行情区间序列（src/features，纯函数）。
 *
 * 负责交易日的去重、排序、当日合并与区间裁剪。
 * 这里没有开盘 / 收盘价：每个交易日只记录全渠道的最低价与最高价。
 */

import type { MarketBar } from '../../shared/market-types.js';

/** 按日期升序排序（不改原数组）。 */
export function sortBars(bars: MarketBar[]): MarketBar[] {
  return [...bars].sort((a, b) => a.date.localeCompare(b.date));
}

/** 按日期去重（同一天以后出现的为准）并升序排序。 */
export function dedupeBars(bars: MarketBar[]): MarketBar[] {
  const byDate = new Map<string, MarketBar>();
  for (const bar of bars) byDate.set(bar.date, bar);
  return sortBars([...byDate.values()]);
}

/**
 * 把当日区间合并进历史序列。
 * 入参：历史区间、当日区间（可能为 null）、当日日期。
 * 返回：升序序列；当日无报价时沿用前一日区间并标记 stale。
 */
export function mergeToday(
  history: MarketBar[],
  today: MarketBar | null,
  date: string,
): MarketBar[] {
  const past = history.filter((bar) => bar.date < date);
  if (today) return sortBars([...past, today]);

  const last = past[past.length - 1];
  if (!last) return sortBars(past);

  return sortBars([
    ...past,
    {
      date,
      low: last.low,
      high: last.high,
      mid: last.mid,
      avg: last.avg,
      sampleCount: 0,
      regionCount: 0,
      providerCount: 0,
      stale: true,
    },
  ]);
}

/**
 * 截取最近 N 个交易日。
 * 入参：升序区间、天数（<=0 表示全部）。
 * 返回：截取后的新数组。
 */
export function sliceBars(bars: MarketBar[], days: number): MarketBar[] {
  if (days <= 0 || bars.length <= days) return bars;
  return bars.slice(bars.length - days);
}
