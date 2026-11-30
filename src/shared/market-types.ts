/**
 * 算力行情共享类型（src/shared）。
 *
 * 行情把「卡型 × 渠道 × 计费方式」抽象成标的（instrument），
 * 每日收盘后聚合出一根日 K（open/high/low/close）。
 * 价格统一折算为 CNY，单位：
 *   - hourly  → 元 / 卡时
 *   - monthly → 元 / 卡·月
 * Web 端、features 纯函数与 backend 服务共用同一份定义。
 */

import type { Availability, Currency, DataSource } from './types';

/** 计费方式：卡时 / 整机月租。 */
export type MarketMode = 'hourly' | 'monthly';

/** 一根日 K。 */
export interface MarketBar {
  /** 交易日，YYYY-MM-DD（Asia/Shanghai）。 */
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  /** 当日全部报价均值。 */
  avg: number;
  /** 当日报价样本数。 */
  sampleCount: number;
  /** 当日覆盖区域数。 */
  regionCount: number;
  /** 当日无报价、沿用前收。 */
  stale?: boolean;
}

/** 当前在售的区域报价（详情页展示）。 */
export interface MarketQuote {
  id: string;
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

/** 行情标的：一张卡在某个渠道、某种计费方式下的价格序列。 */
export interface MarketInstrument {
  key: string;
  mode: MarketMode;
  providerId: string;
  providerShort: string;
  providerName: string;
  gpu: string;
  vramGb: number;
  gpuCount: number;
  /** 最新收盘价（元 / 卡时 或 元 / 卡·月）。 */
  price: number;
  currency: Currency;
  /** 相对前收的涨跌幅，0.012 表示 +1.2%；无前收为 null。 */
  changePct: number | null;
  regionCount: number;
  quoteCount: number;
  availability: Availability;
  /** 最新一根 K 为沿用前收。 */
  stale: boolean;
  sourceUrl: string;
  regions: string[];
  quotes: MarketQuote[];
}

/** 历史文件中的一条序列。 */
export interface MarketSeries {
  key: string;
  mode: MarketMode;
  providerId: string;
  providerShort: string;
  providerName: string;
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

/** GET /api/market 返回体。 */
export interface MarketResponse {
  snapshotAt: string;
  updatedAt: string;
  /** 全部交易日（升序）。 */
  dates: string[];
  instruments: MarketInstrument[];
  /** key → 日 K 序列。 */
  series: Record<string, MarketBar[]>;
  source?: DataSource;
}
