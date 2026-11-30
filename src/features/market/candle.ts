/**
 * 日 K 聚合（src/features，纯函数）。
 *
 * 负责 K 线的时间排序、开盘价继承与区间裁剪，不读写文件、不依赖 DOM。
 * 约定：open = 前一日 close；首日 open = 当日 close。
 */

import type { MarketBar } from '../../shared/market-types.js';

/** 按日期升序排序（不改原数组）。 */
export function sortBars(bars: MarketBar[]): MarketBar[] {
  return [...bars].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * 重新计算开盘价：open = 前一日 close，首日 open = 当日 close。
 * 入参：任意顺序的日 K。
 * 返回：升序、开盘价已修正的新数组。
 */
export function finalizeBars(bars: MarketBar[]): MarketBar[] {
  let prevClose: number | null = null;
  return sortBars(bars).map((bar) => {
    const open = prevClose ?? bar.close;
    prevClose = bar.close;
    return { ...bar, open };
  });
}

/**
 * 把当日 K 线合并进历史序列。
 * 入参：历史日 K、当日日 K（可能为 null）、当日日期。
 * 返回：升序序列；当日无报价时沿用前收并标记 stale。
 */
export function mergeToday(
  history: MarketBar[],
  today: MarketBar | null,
  date: string,
): MarketBar[] {
  const past = history.filter((bar) => bar.date < date);
  if (today) return finalizeBars([...past, today]);

  const last = past[past.length - 1];
  if (!last) return finalizeBars(past);

  return finalizeBars([
    ...past,
    {
      date,
      open: last.close,
      high: last.close,
      low: last.close,
      close: last.close,
      avg: last.close,
      sampleCount: 0,
      regionCount: 0,
      stale: true,
    },
  ]);
}

/**
 * 截取最近 N 个交易日。
 * 入参：升序日 K、天数（<=0 表示全部）。
 * 返回：截取后的新数组。
 */
export function sliceBars(bars: MarketBar[], days: number): MarketBar[] {
  if (days <= 0 || bars.length <= days) return bars;
  return bars.slice(bars.length - days);
}

/**
 * 最新涨跌幅。
 * 入参：升序日 K。
 * 返回：比例（0.012 = +1.2%）；不足两根时返回 null。
 */
export function latestChange(bars: MarketBar[]): number | null {
  const latest = bars[bars.length - 1];
  const prev = bars[bars.length - 2];
  if (!latest || !prev || prev.close <= 0) return null;
  return (latest.close - prev.close) / prev.close;
}
