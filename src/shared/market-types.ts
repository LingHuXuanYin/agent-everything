/**
 * 算力行情共享类型（src/shared）。
 *
 * 行情以「卡型 × 计费方式」为标的，每日记录全渠道的报价区间：
 *   - low  = 当日所有渠道 / 区域报价中的最低价
 *   - high = 当日所有渠道 / 区域报价中的最高价
 *   - mid  = 当日报价中位数，仅作参考
 * 不设开盘 / 收盘价。价格统一折算为 CNY，单位：
 *   - hourly  → 元 / 卡时
 *   - monthly → 元 / 卡·月
 * Web 端、features 纯函数与 backend 服务共用同一份定义。
 */

import type { Availability, Currency, DataSource } from './types';

/** 计费方式：卡时 / 整机月租。 */
export type MarketMode = 'hourly' | 'monthly';

/** 一个交易日的全渠道价格区间。 */
export interface MarketBar {
  /** 交易日，YYYY-MM-DD（Asia/Shanghai）。 */
  date: string;
  /** 当日全渠道最低价。 */
  low: number;
  /** 当日全渠道最高价。 */
  high: number;
  /** 当日报价中位数（参考）。 */
  mid: number;
  /** 当日全部报价均值。 */
  avg: number;
  /** 当日报价样本数。 */
  sampleCount: number;
  /** 当日覆盖区域数。 */
  regionCount: number;
  /** 当日覆盖渠道数。 */
  providerCount: number;
  /** 当日无报价、沿用前一日区间。 */
  stale?: boolean;
}

/** 当前在售的区域报价（详情页展示）。 */
export interface MarketQuote {
  id: string;
  providerId: string;
  providerShort: string;
  providerName: string;
  region: string;
  /** 归一化单价（元 / 卡时 或 元 / 卡·月）。 */
  unitPrice: number;
  /** 原始报价（整机月租 / 卡时）。 */
  price: number;
  gpuCount: number;
  vramGb: number;
  availability: Availability;
  minTerm: string;
  sourceUrl: string;
}

/** 行情标的：一个卡型在某种计费方式下的全渠道价格区间。 */
export interface MarketInstrument {
  key: string;
  mode: MarketMode;
  gpu: string;
  vramGb: number;
  /** 最新交易日的最低价。 */
  low: number;
  /** 最新交易日的最高价。 */
  high: number;
  /** 最新交易日的报价中位数。 */
  mid: number;
  /** 最新交易日的报价均值。 */
  avg: number;
  currency: Currency;
  /** 当前在售渠道数。 */
  channelCount: number;
  regionCount: number;
  quoteCount: number;
  availability: Availability;
  /** 最新区间为沿用前一日。 */
  stale: boolean;
  sourceUrl: string;
  regions: string[];
  quotes: MarketQuote[];
}

/** 历史文件中的一条序列。 */
export interface MarketSeries {
  key: string;
  mode: MarketMode;
  gpu: string;
  vramGb: number;
  currency: Currency;
  bars: MarketBar[];
}

/** data/market-history.json。 */
export interface MarketHistoryFile {
  meta: {
    version: string;
    updatedAt: string;
    currency: 'CNY';
    unit: string;
    note: string;
  };
  series: MarketSeries[];
}

/** 卡参数（data/gpu-specs.json）。 */
export interface GpuSpec {
  vendor: string;
  architecture: string;
  /** 发布 / 上市时间，YYYY-MM。 */
  releaseDate: string;
  /** FP16 Tensor Core 稠密算力，TFLOPS；无公开数据时为 null。 */
  fp16Tflops: number | null;
  vramGb: number;
  /** 显存带宽，GB/s。 */
  memoryBandwidthGbps: number | null;
  interconnect: string;
  tdpW: number | null;
}

/** data/gpu-specs.json 文件结构；specs 的键为 `${gpu}|${vramGb}`。 */
export interface GpuSpecFile {
  meta: {
    version: string;
    updatedAt: string;
    note: string;
  };
  specs: Record<string, GpuSpec>;
}

/** GET /api/market 返回体。 */
export interface MarketResponse {
  snapshotAt: string;
  updatedAt: string;
  /** 全部交易日（升序）。 */
  dates: string[];
  instruments: MarketInstrument[];
  /** key → 每日区间序列。 */
  series: Record<string, MarketBar[]>;
  /** `${gpu}|${vramGb}` → 卡参数。 */
  specs: Record<string, GpuSpec>;
  source?: DataSource;
}
