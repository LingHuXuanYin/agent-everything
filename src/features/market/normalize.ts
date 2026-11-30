/**
 * 行情归一化（src/features，纯函数）。
 *
 * 把 Snapshot 中某一计费方式的报价，按卡型聚合为：
 *   - 当前各渠道 / 区域报价（详情页表格）
 *   - 当日价格区间（low / high，另存 mid / avg 供参考）
 *
 * 价格统一折算到 CNY，并按 GPU 数量摊成单卡价格，保证跨整机 / 单卡可比。
 * 行情标的是「卡型 × 计费方式」，渠道只作为当日报价来源。
 */

import type {
  Availability,
  Currency,
  GpuBaremetalOffer,
  GpuHourlyOffer,
  Snapshot,
} from '../../shared/types.js';
import type {
  MarketBar,
  MarketInstrument,
  MarketMode,
  MarketQuote,
} from '../../shared/market-types.js';

type GpuOffer = GpuBaremetalOffer | GpuHourlyOffer;

/** 行情标的信息（不含价格序列）。 */
export interface MarketSeriesMeta {
  key: string;
  mode: MarketMode;
  gpu: string;
  vramGb: number;
  currency: Currency;
}

/** 当日区域报价（带归属信息，供前端聚合）。 */
export interface MarketDayQuote extends MarketQuote {
  key: string;
  mode: MarketMode;
  gpu: string;
}

/** 单个快照聚合出的一天行情。 */
export interface MarketDay {
  date: string;
  mode: MarketMode;
  bars: Record<string, MarketBar>;
  metas: Record<string, MarketSeriesMeta>;
  quotes: Record<string, MarketDayQuote[]>;
}

/** 标的键：计费方式 + 卡型 + 显存（避免 40GB / 80GB 混在同一区间）。 */
export function instrumentKey(mode: MarketMode, gpu: string, vramGb: number): string {
  return `${mode}:${gpu}:${vramGb}`;
}

/** 折算为 CNY。 */
function toCny(amount: number, currency: Currency, cnyRate: number): number {
  if (currency === 'CNY') return amount;
  return amount * cnyRate;
}

/** 价格保留 4 位小数，去掉浮点误差。 */
function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/** 中位数；空数组返回 0。 */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/** 汇总可用状态：只要有一个可租即 available。 */
function mergeAvailability(values: Availability[]): Availability {
  if (values.includes('available')) return 'available';
  if (values.includes('limited')) return 'limited';
  return 'waitlist';
}

/**
 * 用单个快照构建当日行情。
 * 入参：完整 Snapshot、计费方式。
 * 返回：当日各卡型的价格区间、标的元信息与渠道报价。
 */
export function buildMarketDay(snapshot: Snapshot, mode: MarketMode): MarketDay {
  const date = snapshot.meta.snapshotAt.slice(0, 10);
  const cnyRate = snapshot.meta.rates.CNY;
  const providers = new Map(snapshot.providers.map((provider) => [provider.id, provider]));
  const offers: GpuOffer[] = mode === 'hourly' ? snapshot.gpuHourly : snapshot.gpuBaremetal;

  const groups = new Map<string, GpuOffer[]>();
  for (const offer of offers) {
    if (!offer.gpu || !(offer.price > 0)) continue;
    const key = instrumentKey(mode, offer.gpu, offer.vramGb);
    const list = groups.get(key);
    if (list) list.push(offer);
    else groups.set(key, [offer]);
  }

  const bars: Record<string, MarketBar> = {};
  const metas: Record<string, MarketSeriesMeta> = {};
  const quotes: Record<string, MarketDayQuote[]> = {};

  for (const [key, group] of groups) {
    const gpu = group[0].gpu;
    const unitPrices: number[] = [];
    const dayQuotes: MarketDayQuote[] = [];

    for (const offer of group) {
      const provider = providers.get(offer.providerId);
      const gpuCount = offer.gpuCount > 0 ? offer.gpuCount : 1;
      const unitPrice = round(toCny(offer.price, offer.currency, cnyRate) / gpuCount);
      unitPrices.push(unitPrice);
      dayQuotes.push({
        key,
        mode,
        gpu,
        id: offer.id,
        providerId: offer.providerId,
        providerShort: provider?.short ?? offer.providerId,
        providerName: provider?.name ?? offer.providerId,
        region: offer.region,
        unitPrice,
        price: offer.price,
        gpuCount,
        vramGb: offer.vramGb,
        availability: offer.availability,
        minTerm: offer.minTerm,
        sourceUrl: offer.sourceUrl,
      });
    }

    const regionCount = new Set(dayQuotes.map((quote) => quote.region)).size;
    const providerCount = new Set(dayQuotes.map((quote) => quote.providerId)).size;

    bars[key] = {
      date,
      low: round(Math.min(...unitPrices)),
      high: round(Math.max(...unitPrices)),
      mid: round(median(unitPrices)),
      avg: round(unitPrices.reduce((sum, value) => sum + value, 0) / unitPrices.length),
      sampleCount: unitPrices.length,
      regionCount,
      providerCount,
    };

    metas[key] = {
      key,
      mode,
      gpu,
      vramGb: group[0].vramGb,
      currency: 'CNY',
    };

    quotes[key] = dayQuotes;
  }

  return { date, mode, bars, metas, quotes };
}

/**
 * 由标的元信息 + 当前渠道报价 + 区间序列组装列表项。
 * 入参：元信息、当日全部报价、已排序的区间序列。
 * 返回：MarketInstrument；无序列时区间为 0。
 */
export function buildInstrument(
  meta: MarketSeriesMeta,
  quotes: MarketQuote[],
  bars: MarketBar[],
): MarketInstrument {
  const latest = bars[bars.length - 1];
  const regions = [...new Set(quotes.map((quote) => quote.region))].sort((a, b) =>
    a.localeCompare(b, 'zh-Hans-CN'),
  );

  return {
    key: meta.key,
    mode: meta.mode,
    gpu: meta.gpu,
    vramGb: meta.vramGb,
    low: latest?.low ?? 0,
    high: latest?.high ?? 0,
    mid: latest?.mid ?? 0,
    avg: latest?.avg ?? 0,
    currency: meta.currency,
    channelCount: new Set(quotes.map((quote) => quote.providerId)).size,
    regionCount: regions.length,
    quoteCount: quotes.length,
    availability: mergeAvailability(quotes.map((quote) => quote.availability)),
    stale: latest?.stale ?? quotes.length === 0,
    sourceUrl: quotes[0]?.sourceUrl ?? '',
    regions,
    quotes,
  };
}
