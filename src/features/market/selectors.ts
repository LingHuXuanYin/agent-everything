/**
 * 行情筛选与摘要（src/features，纯函数）。
 *
 * 列表只展示「一个卡型一行」，渠道报价在详情页查看；
 * 这里只负责按计费方式 / 关键词过滤与排序。
 */

import type { MarketInstrument, MarketMode } from '../../shared/market-types.js';

/** 列表排序键。 */
export type MarketSortKey = 'low' | 'high' | 'range' | 'name';
export type SortDir = 'asc' | 'desc';

export interface MarketFilter {
  mode: MarketMode;
  query: string;
  sort: MarketSortKey;
  dir: SortDir;
}

const collator = new Intl.Collator('zh-Hans-CN');

/** 搜索匹配：卡型、区域、渠道名。 */
function matches(instrument: MarketInstrument, needle: string): boolean {
  if (!needle) return true;
  const haystack = [
    instrument.gpu,
    ...instrument.regions,
    ...instrument.quotes.map((quote) => quote.providerName),
    ...instrument.quotes.map((quote) => quote.providerShort),
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(needle);
}

/** 按模式、关键词过滤，并按指定键排序。 */
export function filterInstruments(
  instruments: MarketInstrument[],
  filter: MarketFilter,
): MarketInstrument[] {
  const needle = filter.query.trim().toLowerCase();
  const rows = instruments.filter(
    (instrument) => instrument.mode === filter.mode && matches(instrument, needle),
  );

  const sign = filter.dir === 'asc' ? 1 : -1;
  return rows.sort((a, b) => {
    if (filter.sort === 'name') return sign * collator.compare(a.gpu, b.gpu);
    if (filter.sort === 'high') return sign * (a.high - b.high);
    if (filter.sort === 'range') {
      return sign * (a.high - a.low - (b.high - b.low));
    }
    return sign * (a.low - b.low);
  });
}

/** 列表页顶部摘要。 */
export function summarize(instruments: MarketInstrument[]): {
  cards: number;
  channels: number;
  quotes: number;
  regions: number;
  stale: number;
} {
  const channels = new Set<string>();
  const regions = new Set<string>();
  let quotes = 0;
  let stale = 0;
  for (const instrument of instruments) {
    if (instrument.stale) stale += 1;
    quotes += instrument.quoteCount;
    for (const quote of instrument.quotes) {
      channels.add(quote.providerId);
      regions.add(quote.region);
    }
  }
  return { cards: instruments.length, channels: channels.size, quotes, regions: regions.size, stale };
}
