/**
 * 行情归一化（src/features，纯函数）。
 *
 * 把 Snapshot 中某一计费方式的报价，按「卡型 × 渠道」聚合成：
 *   - 当前区域报价（详情页表格）
 *   - 当日一根日 K（收盘 = 各区域最后报价的中位数）
 *
 * 价格统一折算到 CNY，并按 GPU 数量摊成单卡价格，保证跨整机 / 单卡可比。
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
  providerId: string;
  providerShort: string;
  providerName: string;
  gpu: string;
  vramGb: number;
  currency: Currency;
}

/** 当日区域报价（带归属信息，供前端聚合）。 */
export interface MarketDayQuote extends MarketQuote {
  key: string;
  mode: MarketMode;
  providerId: string;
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

/** 标的键：模式 + 渠道 + 卡型。 */
export function instrumentKey(mode: MarketMode, providerId: string, gpu: string): string {
  return `${mode}:${providerId}:${gpu}`;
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

/** 取出现次数最多的值，次数相同取较大值。 */
function modeValue(values: number[]): number {
  const count = new Map<number, number>();
  for (const value of values) count.set(value, (count.get(value) ?? 0) + 1);
  let best = values[0] ?? 1;
  let bestCount = -1;
  for (const [value, times] of count) {
    if (times > bestCount || (times === bestCount && value > best)) {
      best = value;
      bestCount = times;
    }
  }
  return best;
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
 * 返回：当日各标的的日 K、标的元信息与区域报价；无报价的计费方式返回空集合。
 */
export function buildMarketDay(snapshot: Snapshot, mode: MarketMode): MarketDay {
  const date = snapshot.meta.snapshotAt.slice(0, 10);
  const cnyRate = snapshot.meta.rates.CNY;
  const providers = new Map(snapshot.providers.map((provider) => [provider.id, provider]));
  const offers: GpuOffer[] = mode === 'hourly' ? snapshot.gpuHourly : snapshot.gpuBaremetal;

  const groups = new Map<string, GpuOffer[]>();
  for (const offer of offers) {
    if (!offer.gpu || !(offer.price > 0)) continue;
    const key = instrumentKey(mode, offer.providerId, offer.gpu);
    const list = groups.get(key);
    if (list) list.push(offer);
    else groups.set(key, [offer]);
  }

  const bars: Record<string, MarketBar> = {};
  const metas: Record<string, MarketSeriesMeta> = {};
  const quotes: Record<string, MarketDayQuote[]> = {};

  for (const [key, group] of groups) {
    const providerId = group[0].providerId;
    const gpu = group[0].gpu;
    const provider = providers.get(providerId);

    const unitPrices: number[] = [];
    const regionLast = new Map<string, number>();
    const dayQuotes: MarketDayQuote[] = [];

    for (const offer of group) {
      const gpuCount = offer.gpuCount > 0 ? offer.gpuCount : 1;
      const unitPrice = round(toCny(offer.price, offer.currency, cnyRate) / gpuCount);
      unitPrices.push(unitPrice);
      regionLast.set(offer.region, unitPrice);
      dayQuotes.push({
        key,
        mode,
        providerId,
        gpu,
        id: offer.id,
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

    const close = round(median([...regionLast.values()]));
    const high = round(Math.max(...unitPrices));
    const low = round(Math.min(...unitPrices));
    const avg = round(unitPrices.reduce((sum, value) => sum + value, 0) / unitPrices.length);

    bars[key] = {
      date,
      open: close,
      high,
      low,
      close,
      avg,
      sampleCount: unitPrices.length,
      regionCount: regionLast.size,
    };

    metas[key] = {
      key,
      mode,
      providerId,
      providerShort: provider?.short ?? providerId,
      providerName: provider?.name ?? providerId,
      gpu,
      vramGb: Math.max(...group.map((offer) => offer.vramGb)),
      currency: 'CNY',
    };

    quotes[key] = dayQuotes;
  }

  return { date, mode, bars, metas, quotes };
}

/**
 * 由标的元信息 + 当前报价 + 日 K 序列组装列表项。
 * 入参：元信息、当日报价、已排序的 K 线。
 * 返回：MarketInstrument；无 K 线时价格为 0。
 */
export function buildInstrument(
  meta: MarketSeriesMeta,
  quotes: MarketQuote[],
  bars: MarketBar[],
): MarketInstrument {
  const latest = bars[bars.length - 1];
  const prev = bars[bars.length - 2];
  const price = latest?.close ?? 0;
  const changePct = prev && prev.close > 0 ? (latest.close - prev.close) / prev.close : null;
  const regions = [...new Set(quotes.map((quote) => quote.region))].sort((a, b) =>
    a.localeCompare(b, 'zh-Hans-CN'),
  );
  const gpuCounts = quotes.map((quote) => quote.gpuCount);

  return {
    key: meta.key,
    mode: meta.mode,
    providerId: meta.providerId,
    providerShort: meta.providerShort,
    providerName: meta.providerName,
    gpu: meta.gpu,
    vramGb: meta.vramGb,
    gpuCount: gpuCounts.length > 0 ? modeValue(gpuCounts) : 1,
    price,
    currency: meta.currency,
    changePct,
    regionCount: regions.length,
    quoteCount: quotes.length,
    availability: mergeAvailability(quotes.map((quote) => quote.availability)),
    stale: latest?.stale ?? quotes.length === 0,
    sourceUrl: quotes[0]?.sourceUrl ?? '',
    regions,
    quotes,
  };
}
