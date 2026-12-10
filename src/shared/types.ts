/**
 * 共享类型定义（src/shared）。
 *
 * Web 端、features 逻辑层与 backend 后端共用同一份数据结构，
 * 保证 API 返回值、快照文件与页面渲染三处字段完全一致。
 */

/** 五类报价的稳定分类键，同时作为 API 的 category 取值。 */
export type Category =
  | 'gpu-baremetal'
  | 'gpu-hourly'
  | 'text-api'
  | 'media-api'
  | 'plans';

/** 报价币种。 */
export type Currency = 'USD' | 'CNY';

/** 资源可用状态。 */
export type Availability = 'available' | 'limited' | 'waitlist';

/** 快照实际来源：supabase 优先，缺失时回退本地文件或两者混合。 */
export type DataSource = 'supabase' | 'local' | 'mixed';

/** 快照元信息。 */
export interface Meta {
  version: string;
  /** ISO 时间字符串，统一带 +08:00（北京时间）。 */
  snapshotAt: string;
  /** 币种折算汇率。 */
  rates: { USD: number; CNY: number };
  note: string;
}

/** 供应商基础信息。 */
export interface Provider {
  id: string;
  name: string;
  short: string;
  region: 'US' | 'CN' | 'EU';
  homepage: string;
}

/** GPU 裸金属（整机月租）报价。 */
export interface GpuBaremetalOffer {
  id: string;
  providerId: string;
  product: string;
  gpu: string;
  gpuCount: number;
  vramGb: number;
  /** 整机内存，GiB。 */
  memoryGb?: number;
  price: number;
  currency: Currency;
  region: string;
  minTerm: string;
  availability: Availability;
  sourceUrl: string;
}

/** GPU 卡时（按小时）报价。 */
export interface GpuHourlyOffer {
  id: string;
  providerId: string;
  gpu: string;
  gpuCount: number;
  vramGb: number;
  /** 整机内存，GiB。 */
  memoryGb?: number;
  price: number;
  prevPrice?: number;
  currency: Currency;
  region: string;
  minTerm: string;
  availability: Availability;
  sourceUrl: string;
}

/** 文本模型 token 报价（按 1M tokens 计）。 */
export interface TextModelOffer {
  id: string;
  providerId: string;
  model: string;
  contextK: number;
  inputPerM: number;
  outputPerM: number;
  cachedInputPerM?: number;
  currency: Currency;
  sourceUrl: string;
}

/** 图像 / 视频生成模型报价。 */
export interface MediaModelOffer {
  id: string;
  providerId: string;
  model: string;
  kind: 'image' | 'video';
  unit: 'image' | 'second';
  price: number;
  currency: Currency;
  resolution: string;
  sourceUrl: string;
}

/** 月费套餐报价。 */
export interface PlanOffer {
  id: string;
  providerId: string;
  name: string;
  monthly: number;
  currency: Currency;
  highlights: string[];
  sourceUrl: string;
}

/** 完整价格快照：五类报价 + 供应商 + 元信息。 */
export interface Snapshot {
  meta: Meta;
  providers: Provider[];
  gpuBaremetal: GpuBaremetalOffer[];
  gpuHourly: GpuHourlyOffer[];
  textModels: TextModelOffer[];
  mediaModels: MediaModelOffer[];
  plans: PlanOffer[];
}

/** 覆盖统计：记录数、供应商数、快照时间与数据来源。 */
export interface Overview {
  snapshotAt: string;
  providers: number;
  records: number;
  categories: number;
  counts: Record<Category, number>;
  source?: DataSource;
}
