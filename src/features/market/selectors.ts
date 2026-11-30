/**
 * 行情筛选与分组（src/features，纯函数）。
 *
 * 卡列表按卡型分组，组内是各渠道标的；这里只做数据整理，
 * 排序方向、URL 状态与展开交互由页面负责。
 */

import type { MarketInstrument, MarketMode } from '../../shared/market-types.js';

/** 列表排序键。 */
export type MarketSortKey = 'price' | 'change' | 'name';
export type SortDir = 'asc' | 'desc';

export interface MarketFilter {
  mode: MarketMode;
  query: string;
  providerId: string;
  sort: MarketSortKey;
  dir: SortDir;
}

/** 一个卡型分组。 */
export interface MarketGroup {
  gpu: string;
  vramGb: number;
  instruments: MarketInstrument[];
  minPrice: number;
  maxPrice: number;
  channelCount: number;
  avgChange: number | null;
}

const collator = new Intl.Collator('zh-Hans-CN');

/** 搜索匹配：卡型、渠道名、区域。 */
function matches(instrument: MarketInstrument, needle: string): boolean {
  if (!needle) return true;
  const haystack = [
    instrument.gpu,
    instrument.providerName,
    instrument.providerShort,
    ...instrument.regions,
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(needle);
}

/** 按模式、关键词、渠道过滤，并按指定键排序。 */
export function filterInstruments(
  instruments: MarketInstrument[],
  filter: MarketFilter,
): MarketInstrument[] {
  const needle = filter.query.trim().toLowerCase();
  const rows = instruments.filter((instrument) => {
    if (instrument.mode !== filter.mode) return false;
    if (filter.providerId !== 'all' && instrument.providerId !== filter.providerId) return false;
    return matches(instrument, needle);
  });

  const sign = filter.dir === 'asc' ? 1 : -1;
  return rows.sort((a, b) => {
    if (filter.sort === 'name') {
      return sign * collator.compare(a.gpu, b.gpu);
    }
    if (filter.sort === 'change') {
      return sign * ((a.changePct ?? 0) - (b.changePct ?? 0));
    }
    return sign * (a.price - b.price);
  });
}

/**
 * 按卡型分组。
 * 返回：组内按价格升序；组间按渠道数降序、卡型名升序。
 */
export function groupByGpu(instruments: MarketInstrument[]): MarketGroup[] {
  const groups = new Map<string, MarketInstrument[]>();
  for (const instrument of instruments) {
    const list = groups.get(instrument.gpu);
    if (list) list.push(instrument);
    else groups.set(instrument.gpu, [instrument]);
  }

  return [...groups.entries()]
    .map(([gpu, list]) => {
      const sorted = [...list].sort((a, b) => a.price - b.price);
      const prices = sorted.map((instrument) => instrument.price);
      const changes = sorted
        .map((instrument) => instrument.changePct)
        .filter((value): value is number => value !== null);
      return {
        gpu,
        vramGb: Math.max(...sorted.map((instrument) => instrument.vramGb)),
        instruments: sorted,
        minPrice: Math.min(...prices),
        maxPrice: Math.max(...prices),
        channelCount: sorted.length,
        avgChange:
          changes.length > 0 ? changes.reduce((sum, value) => sum + value, 0) / changes.length : null,
      };
    })
    .sort((a, b) => b.channelCount - a.channelCount || collator.compare(a.gpu, b.gpu));
}

/** 列表页顶部摘要。 */
export function summarize(instruments: MarketInstrument[]): {
  total: number;
  providers: number;
  up: number;
  down: number;
  flat: number;
  stale: number;
} {
  const providers = new Set(instruments.map((instrument) => instrument.providerId));
  let up = 0;
  let down = 0;
  let flat = 0;
  let stale = 0;
  for (const instrument of instruments) {
    if (instrument.stale) stale += 1;
    const change = instrument.changePct;
    if (change === null || change === 0) flat += 1;
    else if (change > 0) up += 1;
    else down += 1;
  }
  return { total: instruments.length, providers: providers.size, up, down, flat, stale };
}

/** 可选的渠道列表（按中文名排序），用于筛选下拉。 */
export function providerOptions(
  instruments: MarketInstrument[],
): Array<{ id: string; name: string }> {
  const map = new Map<string, string>();
  for (const instrument of instruments) {
    map.set(instrument.providerId, instrument.providerShort);
  }
  return [...map.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => collator.compare(a.name, b.name));
}
